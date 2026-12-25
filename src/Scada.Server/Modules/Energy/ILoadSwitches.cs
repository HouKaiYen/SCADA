namespace Scada.Server.Modules.Energy;

/// <summary>一台設備的啟停點；PointId 為 null 代表找不到唯一的啟停點，IsOn 為 null 代表讀不到目前狀態。</summary>
internal sealed record LoadSwitch(Guid EquipmentId, string Name, Guid? PointId, bool? IsOn);

/// <summary>需量卸載送出停止之後的狀況：Stopped 為停止命令有寫入，ChangedBy 為之後改動它的來源。</summary>
internal sealed record LoadStopHistory(bool Stopped, string? ChangedBy);

internal interface ILoadSwitches
{
    Task<IReadOnlyList<LoadSwitch>> ReadAsync(IReadOnlyList<Guid> equipmentIds, CancellationToken token);

    Task<LoadStopHistory> SinceAsync(Guid pointId, DateTime since, CancellationToken token);
}
