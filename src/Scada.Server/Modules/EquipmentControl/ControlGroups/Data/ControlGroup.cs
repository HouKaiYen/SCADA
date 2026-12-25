namespace Scada.Server.Modules.EquipmentControl.ControlGroups;

/// <summary>控制群組：每個成員各存自己套用時的值。</summary>
internal sealed class ControlGroup
{
    public Guid Id { get; init; }
    public int Revision { get; set; }
    public required string Name { get; set; }
}

/// <summary>
/// 群組成員。值以顯示單位保存；點位刪除後成員列保留、點位關聯清空，以加入時的名稱指出失效的是哪一個。
/// </summary>
internal sealed class ControlGroupMember
{
    public Guid GroupId { get; init; }
    public int Position { get; set; }
    public Guid? PointId { get; set; }
    public double Value { get; set; }
    public required string EquipmentName { get; set; }
    public required string PointName { get; set; }
}
