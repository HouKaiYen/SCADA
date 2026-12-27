using Scada.Server.Modules.Energy;

namespace Scada.Server.Modules.Alarms;

internal interface IStageAlarms
{
    /// <summary>產生卸載階段的警報；該階段已有發生中的警報時不重複產生。</summary>
    Task RaiseAsync(int stage, string level, string text, CancellationToken token);

    /// <summary>解除卸載階段的警報並保留紀錄。</summary>
    Task RecoverAsync(int stage, CancellationToken token);
}
