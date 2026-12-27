using Scada.Server.Database;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Alarms.AlarmGroups;

/// <summary>群組警報取代成員的單點警報，因此看得到任一成員所屬子系統的人都要看得到這則警報。</summary>
internal static class AlarmGroupScope
{
    /// <summary>以屬性設定值，後續的篩選才能轉成資料庫查詢。</summary>
    internal sealed record Member
    {
        public Guid RuleId { get; init; }
        public required string SubsystemId { get; init; }
    }

    /// <summary>各群組成員所屬的子系統；同一群組可能有多列相同的子系統。</summary>
    public static IQueryable<Member> Members(ScadaDbContext database) =>
        from member in database.Set<AlarmGroupMember>()
        join card in database.Set<EquipmentPoint>() on member.PointId equals card.PointId
        join equipment in database.Set<EquipmentItem>() on card.EquipmentId equals equipment.Id
        select new Member { RuleId = member.RuleId, SubsystemId = equipment.SubsystemId };
}
