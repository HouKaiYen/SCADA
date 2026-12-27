using Scada.Server.Modules.Alarms;

namespace Scada.Server.Modules.Acquisition;

/// <summary>採集進度：記錄最近一輪成功完成的採集，並通知等待新讀值的警報與連動。</summary>
internal sealed class SamplingProgress : ISamplingProgress
{
    private volatile SamplingRound? lastRound;
    private volatile SamplingRound? lastCompleted;
    private TaskCompletionSource next = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public SamplingRound? LastRound => lastRound;

    public DateTime? LastCompleted => lastCompleted is { } round ? round.StartedAt : null;

    public Task NextRound => Volatile.Read(ref next).Task;

    public void Completed(SamplingRound round)
    {
        lastCompleted = round;
        Report(round);
    }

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
