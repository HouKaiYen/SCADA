namespace Scada.Server.Modules.Acquisition;

/// <summary>
/// 各連線各自讀取、互不等待：每輪對沒有在讀的連線開始一次讀取，最多等待 <paramref name="patience"/>，
/// 只回傳已讀完的連線；還沒讀完的留到之後的輪次取用，期間不重複開始。由採集服務單一迴圈呼叫。
/// </summary>
internal sealed class ConnectionPolls<TResult>(TimeSpan patience, TimeProvider clock)
{
    private readonly Dictionary<Guid, Task<TResult>> running = [];

    public async Task<IReadOnlyDictionary<Guid, TResult>> CollectAsync(
        IReadOnlyDictionary<Guid, Func<Task<TResult>>> reads, CancellationToken cancellationToken)
    {
        List<Task> started = [];
        foreach ((Guid connection, Func<Task<TResult>> read) in reads)
        {
            if (!running.ContainsKey(connection))
            {
                // 驅動的讀取會占住執行緒，放到背景執行才不會擋住其他連線
                started.Add(running[connection] = Task.Run(read, cancellationToken));
            }
        }

        // 只等本輪開始的讀取；前幾輪留下的已經等過，不再拖慢這一輪
        await Task.WhenAny(Task.WhenAll(started), Task.Delay(patience, clock, cancellationToken));
        cancellationToken.ThrowIfCancellationRequested();

        Dictionary<Guid, TResult> finished = [];
        foreach ((Guid connection, Task<TResult> task) in running.Where(item => item.Value.IsCompleted).ToArray())
        {
            running.Remove(connection);
            finished[connection] = await task;
        }
        return finished;
    }
}
