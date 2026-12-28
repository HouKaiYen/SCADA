using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.History;

/// <summary>控制對象的設備、名稱與控制值文字，供操作紀錄與控制衝突共用。</summary>
internal sealed class ControlTargetTexts
{
    internal sealed record Card(Guid PointId, string OffText, string OnText, Guid EquipmentId, string Name, string SubsystemId);

    private readonly Dictionary<Guid, Card> cards;
    private readonly Dictionary<Guid, string> pointNames;
    private readonly ILookup<Guid, PointState> states;
    private readonly Dictionary<Guid, ValueScale> scales;

    private ControlTargetTexts(Dictionary<Guid, Card> cards, Dictionary<Guid, string> pointNames,
        ILookup<Guid, PointState> states, Dictionary<Guid, ValueScale> scales)
    {
        this.cards = cards;
        this.pointNames = pointNames;
        this.states = states;
        this.scales = scales;
    }

    public static async Task<ControlTargetTexts> LoadAsync(ScadaDbContext database, Guid[] points, CancellationToken token)
    {
        Dictionary<Guid, Card> cards = await (
            from card in database.Set<EquipmentPoint>().AsNoTracking()
            join equipment in database.Set<EquipmentItem>().AsNoTracking() on card.EquipmentId equals equipment.Id
            where points.Contains(card.PointId)
            select new Card(card.PointId, card.OffText, card.OnText, equipment.Id, equipment.Name, equipment.SubsystemId))
            .ToDictionaryAsync(row => row.PointId, token);
        Dictionary<Guid, string> pointNames = await database.Set<Point>().AsNoTracking()
            .Where(point => points.Contains(point.Id)).ToDictionaryAsync(point => point.Id, point => point.Name, token);
        ILookup<Guid, PointState> states = (await database.Set<PointState>().AsNoTracking()
            .Where(state => points.Contains(state.PointId)).ToListAsync(token)).ToLookup(state => state.PointId);
        return new(cards, pointNames, states, await GroupTargetReader.ScalesAsync(database, points, token));
    }

    public Card? CardOf(Guid point) => cards.GetValueOrDefault(point);

    /// <summary>「設備－點位」；沒有所屬設備時只有點位名稱。</summary>
    public string Target(Guid point)
    {
        string name = pointNames.GetValueOrDefault(point) ?? AuditTargetNames.Deleted(point);
        return CardOf(point) is { } card ? $"{card.Name}－{name}" : name;
    }

    /// <summary>設備控制或警報開關的值；沒有對應文字時為 null，由畫面顯示數字。</summary>
    public string? Value(EquipmentControlAudit item) => item.TargetKind switch
    {
        "arming" => item.Value == 1 ? "警報開啟" : "警報關閉",
        "control" => GroupValues.ToText(item.Value, scales.GetValueOrDefault(item.PointId))
            ?? states[item.PointId].FirstOrDefault(state => state.Code == item.Value)?.Text
            ?? (item.Value == 1 ? CardOf(item.PointId)?.OnText : item.Value == 0 ? CardOf(item.PointId)?.OffText : null) switch
            {
                { Length: > 0 } label => label,
                _ => null
            },
        _ => null
    };
}
