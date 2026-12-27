using Scada.Server.Modules.Equipment.AlarmSettings;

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
    public int Revision { get; set; }
    /// <summary>警報跳轉目標；三個欄位一起設定或一起為空。</summary>
    public string? AlarmTargetKind { get; private set; }
    public string? AlarmTargetSubsystemId { get; private set; }
    public Guid? AlarmTargetPageId { get; private set; }

    public AlarmTarget? AlarmTarget
    {
        get => AlarmTargetKind is null ? null : new(AlarmTargetKind, AlarmTargetSubsystemId, AlarmTargetPageId);
        set => (AlarmTargetKind, AlarmTargetSubsystemId, AlarmTargetPageId) =
            (value?.Kind, value?.SubsystemId, value?.PageId);
    }
}
