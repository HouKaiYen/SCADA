using Scada.Server.Modules.Alarms;

namespace Scada.Server.Modules.Acquisition;

/// <summary>採集進度：記錄最近一輪成功完成的採集，供警報判斷讀值是否已依最新設定算出。</summary>
internal sealed class SamplingProgress : ISamplingProgress
{
    private volatile SamplingRound? lastRound;

    public SamplingRound? LastRound => lastRound;

    public void Completed(SamplingRound round) => lastRound = round;
}
