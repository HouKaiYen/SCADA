using Scada.Server.Modules.Alarms;

namespace Scada.Server.Modules.Acquisition;

/// <summary>採集進度：記錄最近一輪成功完成的採集是何時開始的，供警報判斷讀值是否已依最新設定算出。</summary>
internal sealed class SamplingProgress : ISamplingProgress
{
    private long startedTicks;

    public DateTime? LastRoundStartedAt
    {
        get
        {
            long ticks = Interlocked.Read(ref startedTicks);
            return ticks == 0 ? null : new DateTime(ticks, DateTimeKind.Utc);
        }
    }

    public void Completed(DateTime roundStartedAt) => Interlocked.Exchange(ref startedTicks, roundStartedAt.Ticks);
}
