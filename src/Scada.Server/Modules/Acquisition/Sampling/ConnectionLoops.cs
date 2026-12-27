using System.Threading.Channels;

namespace Scada.Server.Modules.Acquisition.Sampling;

/// <summary>
/// 每條連線各自持續讀取：讀完把結果放進佇列，休息後立即再讀，不等待其他連線。
/// 結果來不及處理時佇列會滿，讀取先暫停，避免占滿記憶體。
/// 除了讀取本身，其他方法由採集服務的單一迴圈呼叫。
/// </summary>
internal sealed class ConnectionLoops<TResult>(TimeProvider clock, Action<Exception, Guid> onError) : IAsyncDisposable
{
    /// <summary>讀取發生未預期的錯誤後，隔多久再試。</summary>
    public static readonly TimeSpan AfterError = TimeSpan.FromSeconds(1);

    /// <summary>最多保留幾筆還沒處理的結果。</summary>
    public const int Capacity = 4096;

    /// <summary>讀取一輪的方法，以及讀完後休息多久。</summary>
    internal sealed record Job(Func<CancellationToken, Task<TResult>> Read, Func<TResult, TimeSpan> Pause);

    private sealed class Loop(Job job)
    {
        private TaskCompletionSource changed = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private volatile Job current = job;

        public CancellationTokenSource Stop { get; } = new();
        public Task Running { get; set; } = Task.CompletedTask;
        public Job Current => current;
        public Task Changed => Volatile.Read(ref changed).Task;

        /// <summary>改用新的設定，並結束目前的休息。</summary>
        public void Use(Job next)
        {
            current = next;
            Interlocked.Exchange(ref changed, new(TaskCreationOptions.RunContinuationsAsynchronously)).SetResult();
        }
    }

    private readonly Channel<(Guid Connection, TResult Result)> results =
        Channel.CreateBounded<(Guid, TResult)>(new BoundedChannelOptions(Capacity) { SingleReader = true });
    private readonly Dictionary<Guid, Loop> loops = [];
    private Task<bool>? arrival;

    /// <summary>設定要持續讀取的連線：新增的開始讀取，不在其中的停止，其餘改用新的設定。</summary>
    public void Run(IReadOnlyDictionary<Guid, Job> jobs)
    {
        foreach (Guid removed in loops.Keys.Where(id => !jobs.ContainsKey(id)).ToArray())
        {
            loops.Remove(removed, out Loop? loop);
            loop!.Stop.Cancel();
        }

        foreach ((Guid connection, Job job) in jobs)
        {
            if (loops.TryGetValue(connection, out Loop? loop))
            {
                loop.Use(job);
                continue;
            }

            loop = loops[connection] = new Loop(job);
            // 驅動的讀取會占住執行緒，放到背景執行才不會擋住其他連線
            loop.Running = Task.Run(() => ReadAsync(connection, loop), CancellationToken.None);
        }
    }

    /// <summary>等到有讀取結果；時間到仍沒有時回傳 false。</summary>
    public async Task<bool> WaitAsync(TimeSpan longest, TimeProvider timer, CancellationToken cancellationToken)
    {
        // 逾時後沿用同一個等待，不重複登記
        Task<bool> waiting = arrival ??= results.Reader.WaitToReadAsync(CancellationToken.None).AsTask();
        await ((Task)waiting).WaitAsync(longest, timer, cancellationToken)
            .ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        cancellationToken.ThrowIfCancellationRequested();
        return waiting.IsCompleted;
    }

    /// <summary>取出目前全部的讀取結果，依完成順序排列。</summary>
    public IReadOnlyList<(Guid Connection, TResult Result)> Take()
    {
        // 只取呼叫當下已有的結果；取出期間仍會有新的結果進來
        int count = results.Reader.Count;
        List<(Guid, TResult)> taken = new(count);
        while (taken.Count < count && results.Reader.TryRead(out (Guid, TResult) result))
        {
            taken.Add(result);
        }

        if (arrival is { IsCompleted: true })
        {
            arrival = null;
        }

        return taken;
    }

    public async ValueTask DisposeAsync()
    {
        Loop[] stopping = [.. loops.Values];
        Run(new Dictionary<Guid, Job>());
        await Task.WhenAll(stopping.Select(loop => loop.Running));
    }

    private async Task ReadAsync(Guid connection, Loop loop)
    {
        CancellationToken token = loop.Stop.Token;
        while (!token.IsCancellationRequested)
        {
            // 先取得通知再讀取：讀取期間改的設定也會結束接下來的休息
            Task changed = loop.Changed;
            Job job = loop.Current;
            TimeSpan pause;
            try
            {
                TResult result = await job.Read(token);
                pause = job.Pause(result);
                await results.Writer.WriteAsync((connection, result), token);
            }
            catch (Exception error) when (!token.IsCancellationRequested)
            {
                onError(error, connection);
                pause = AfterError;
            }
            catch (Exception) when (token.IsCancellationRequested)
            {
                return;
            }

            await changed.WaitAsync(pause, clock, token).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        }
    }
}
