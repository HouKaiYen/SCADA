namespace Scada.Server.Modules.Alarms;

/// <summary>警報群組：名稱、等級（優先級）與圖示存於同一識別碼的警報規則，這裡只放群組特有的欄位。</summary>
internal sealed record AlarmGroup(Guid RuleId, string? Category, Guid? PageId, int Position);

/// <summary>群組成員：一則點位警報（多狀態點位以代碼區分）；一則只能屬於一個群組。</summary>
internal sealed record AlarmGroupMember(Guid RuleId, Guid PointId, long? Code)
{
    public long Id { get; init; }
}

/// <summary>警報群組整份清單的版本（單列）。</summary>
internal sealed class AlarmGroupRevision
{
    public bool Singleton { get; init; } = true;
    public int Revision { get; set; }
}
