using Microsoft.Extensions.Time.Testing;

namespace Scada.Server.Tests.Database;

/// <summary>手動推進的時鐘；背景工作處理完、開始等待下一次時會建立計時器，測試據此得知已處理完，不必猜測時間。</summary>
internal sealed class WorkerClock() : FakeTimeProvider(DateTimeOffset.UtcNow)
{
    private int waits;

    public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
    {
        ITimer timer = base.CreateTimer(callback, state, dueTime, period);
        Interlocked.Increment(ref waits);
        return timer;
    }

    /// <summary>執行會喚醒背景工作的動作，等它處理完並再次等待。</summary>
    public async Task WakeAsync(Action wake)
    {
        int before = Volatile.Read(ref waits);
        wake();
        using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(20));
        while (Volatile.Read(ref waits) == before)
        {
            await Task.Delay(5, timeout.Token);
        }
    }
}
