using Scada.Server.Modules.Communication;
using System.Collections.Concurrent;
using System.Text.Json.Serialization;

namespace Scada.Server.Modules.CommunicationStatus;

/// <summary>模組異常的原因；部分點位異常時帶失敗數與已啟用點位數。</summary>
internal sealed record CommunicationReason(
    string Kind,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? ExceptionCode,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? FailedCount,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? TotalCount)
{
    public const string PartialFailure = "partialFailure";
}

/// <summary>模組目前的通訊狀態。<see cref="Since"/> 只在異常時有值，為本次異常開始的時間。</summary>
internal sealed record ModuleHealth(bool Normal, CommunicationReason? Reason, DateTime? Since, DateTime? LastSuccessAt);

/// <summary>
/// 追蹤各通訊模組與 BACnet 設備最近一輪取樣的結果。狀態只存在記憶體：每秒更新、保存歷史價值低；
/// 伺服器重新啟動後，在第一輪取樣完成前各模組為「狀態未知」。
/// </summary>
internal sealed class CommunicationHealth
{
    private static readonly string[] Severity =
        [CommunicationFailure.ConnectionFailed, CommunicationFailure.Timeout, CommunicationFailure.ModbusException, CommunicationFailure.DeviceError];

    private readonly ConcurrentDictionary<Guid, ModuleHealth> modules = new();

    /// <summary>記錄模組這一輪各點位的讀取結果（成功為空值）。沒有讀取的模組不需呼叫。</summary>
    public void Record(Guid moduleId, IReadOnlyList<CommunicationFailure?> outcomes, DateTime now)
    {
        if (outcomes.Count == 0)
        {
            return;
        }

        List<CommunicationFailure> failures = [.. outcomes.OfType<CommunicationFailure>()];
        modules.AddOrUpdate(moduleId,
            _ => Next(null, outcomes.Count, failures, now),
            (_, previous) => Next(previous, outcomes.Count, failures, now));
    }

    public ModuleHealth? Module(Guid moduleId) => modules.GetValueOrDefault(moduleId);

    /// <summary>移除已不存在的模組，避免狀態殘留。</summary>
    public void Forget(IReadOnlyCollection<Guid> existing)
    {
        foreach (Guid id in modules.Keys.Where(id => !existing.Contains(id)))
        {
            modules.TryRemove(id, out _);
        }
    }

    private static ModuleHealth Next(ModuleHealth? previous, int total, List<CommunicationFailure> failures, DateTime now)
    {
        DateTime? lastSuccess = failures.Count < total ? now : previous?.LastSuccessAt;
        if (failures.Count == 0)
        {
            return new ModuleHealth(true, null, null, lastSuccess);
        }

        DateTime since = previous is { Normal: false, Since: { } started } ? started : now;
        return new ModuleHealth(false, ReasonOf(total, failures), since, lastSuccess);
    }

    private static CommunicationReason ReasonOf(int total, List<CommunicationFailure> failures)
    {
        if (failures.Count < total)
        {
            return new CommunicationReason(CommunicationReason.PartialFailure, null, failures.Count, total);
        }

        string kind = Severity.First(item => failures.Any(failure => failure.Kind == item));
        int? code = kind == CommunicationFailure.ModbusException
            ? failures.First(failure => failure.Kind == kind).ExceptionCode : null;
        return new CommunicationReason(kind, code, null, null);
    }
}
