namespace Scada.Server.Modules.Reliability;

/// <summary>一台設備在一段期間內的運轉時數；期間內無法判斷狀態，或設定需要重新選擇點位時，三個秒數為 null。</summary>
internal sealed record EquipmentRuntime(Guid Id, string Name, string SubsystemId, double? OperatingSeconds,
    double? OverloadSeconds, double? OfflineSeconds);
