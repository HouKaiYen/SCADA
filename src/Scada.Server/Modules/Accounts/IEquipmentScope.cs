namespace Scada.Server.Modules.Accounts;

/// <summary>授權判斷需要的設備範圍，由設備模組提供。</summary>
internal interface IEquipmentScope
{
    /// <summary>點位所屬的設備；不屬於任何設備時為 null。</summary>
    Task<Guid?> EquipmentOfPointAsync(Guid pointId, CancellationToken token);

    /// <summary>設備所屬的子系統；設備不存在時為 null。</summary>
    Task<string?> SubsystemOfAsync(Guid equipmentId, CancellationToken token);

    Task<bool> IsInAsync(Guid equipmentId, string[] subsystems, CancellationToken token);

    /// <summary>屬於這些子系統設備的點位。</summary>
    Task<HashSet<Guid>> PointsInAsync(IReadOnlyCollection<Guid> points, string[] subsystems, CancellationToken token);

    Task<int> CountExistingAsync(Guid[] equipment, CancellationToken token);
}
