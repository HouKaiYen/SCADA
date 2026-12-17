namespace Scada.Server.Modules.Equipment;

/// <summary>實體設備（例如 AHU、冰水主機），由多個設備點位組成。類別不叫 Equipment 以免與命名空間同名。</summary>
internal sealed class EquipmentItem
{
    public Guid Id { get; init; }
    public required string Name { get; set; }
    public required string SubsystemId { get; set; }
    public Guid? PageId { get; set; }
    public string? Icon { get; set; }
    public Guid? RunPointId { get; set; }
    public bool ShowBesidePlan { get; set; }
    public bool FirePanel { get; set; }
    public int Revision { get; set; }
}
