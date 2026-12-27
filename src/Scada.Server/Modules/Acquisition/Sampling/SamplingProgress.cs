using Scada.Server.Modules.Alarms.Detection;

namespace Scada.Server.Modules.Acquisition.Sampling;

/// <summary>採集進度：記錄最近一輪成功完成的採集，並通知等待新讀值的警報與連動。</summary>
internal sealed class SamplingProgress : ISamplingProgress
{
    private volatile SamplingRound? lastRound;
    private volatile SamplingRound? lastSaved;
    private TaskCompletionSource next = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public SamplingRound? LastRound => lastRound;

    public DateTime? LastSaved => lastSaved?.StartedAt;

    public Task NextRound => Volatile.Read(ref next).Task;

    public void Completed(SamplingRound round)
    {
        Report(round);
    }

    /// <summary>此刻以前的讀值都已存入資料庫。</summary>
    public void Saved(DateTime at) => lastSaved = new SamplingRound(at, new HashSet<Guid>());

    /// <summary>停止採集：之後的讀值不能用來判斷，直到完成新的一輪。</summary>
    public void Stopped()
    {
        if (lastRound is not null)
        {
            Report(null);
        }
    }

    private void Report(SamplingRound? round)
    {
        lastRound = round;
        Interlocked.Exchange(ref next, new(TaskCreationOptions.RunContinuationsAsynchronously)).SetResult();
    }
}
