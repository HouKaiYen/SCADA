using Scada.Server.Modules.Acquisition;

namespace Scada.Server.Tests.Acquisition;

/// <summary>規格 communication-connections「一條連線沒有回應」：讀完的先取用，沒讀完的留到之後的輪次。</summary>
public sealed class ConnectionPollsTests
{
    // 電腦忙碌時背景工作會延後開始，等待時間要留得夠長
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(1);
    private static readonly TimeSpan UntilFinished = TimeSpan.FromMinutes(1);
    private readonly Guid fast = Guid.NewGuid();
    private readonly Guid slow = Guid.NewGuid();

    [Fact]
    public async Task FinishedConnectionsAreReturnedWithoutWaitingForSilentOnes()
    {
        ConnectionPolls<int> polls = new(Patience, TimeProvider.System);
        TaskCompletionSource<int> answer = new();
        int started = 0;
        Dictionary<Guid, Func<Task<int>>> reads = new()
        {
            [fast] = () => Task.FromResult(1),
            [slow] = () =>
            {
                Interlocked.Increment(ref started);
                return answer.Task;
            }
        };

        Assert.Equal([fast], (await polls.CollectAsync(reads, default)).Keys);
        // 還在讀的連線不重複讀取，其他連線照常
        Assert.Equal([fast], (await polls.CollectAsync(reads, default)).Keys);
        Assert.Equal(1, started);

        answer.SetResult(2);
        IReadOnlyDictionary<Guid, int> finished = await polls.CollectAsync(reads, default);
        Assert.Equal(2, finished[slow]);
        await polls.CollectAsync(reads, default);
        Assert.Equal(2, started);
    }

    [Fact]
    public async Task ReturnsAsSoonAsEveryConnectionHasAnswered()
    {
        ConnectionPolls<int> polls = new(UntilFinished, TimeProvider.System);

        Task<IReadOnlyDictionary<Guid, int>> round = polls.CollectAsync(
            new Dictionary<Guid, Func<Task<int>>> { [fast] = () => Task.FromResult(1) }, default);

        Assert.Equal(1, (await round.WaitAsync(TimeSpan.FromSeconds(10)))[fast]);
    }

    [Fact]
    public async Task UnexpectedErrorsAreNotSwallowed()
    {
        ConnectionPolls<int> polls = new(UntilFinished, TimeProvider.System);

        await Assert.ThrowsAsync<InvalidOperationException>(() => polls.CollectAsync(
            new Dictionary<Guid, Func<Task<int>>> { [fast] = () => throw new InvalidOperationException() }, default));
    }
}
