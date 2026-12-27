namespace Scada.Server.Modules.Energy.DemandShedding;

/// <summary>要卸載的設備；PointId 為工程人員指定的啟停點，null 代表自動判斷。</summary>
internal sealed record LoadChoice(Guid EquipmentId, Guid? PointId);

internal sealed record LoadSwitchPoint(Guid PointId, string Name);

/// <summary>
/// 一台設備的啟停點；Points 為可選的點位，PointId 為 null 代表無法決定，IsOn 為 null 代表讀不到目前狀態。
/// </summary>
internal sealed record LoadSwitch(Guid EquipmentId, string Name, Guid? PointId, bool? IsOn, LoadSwitchPoint[] Points);

/// <summary>需量卸載送出停止之後的狀況：Stopped 為停止命令有寫入，ChangedBy 為之後改動它的來源。</summary>
internal sealed record LoadStopHistory(bool Stopped, string? ChangedBy);

internal interface ILoadSwitches
{
    Task<IReadOnlyList<LoadSwitch>> ReadAsync(IReadOnlyList<LoadChoice> loads, CancellationToken token);

    Task<LoadStopHistory> SinceAsync(Guid pointId, DateTime since, CancellationToken token);
}
