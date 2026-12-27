using Scada.Server.Modules.Equipment.PointSettings;
using Columns = Scada.Server.Modules.Acquisition.PointTable.PointTableColumns;

namespace Scada.Server.Modules.Acquisition.PointTable;

/// <summary>把一台設備的待發布點位併入現有內容、接上實際值並發布。</summary>
internal sealed class PointTablePublishService(EquipmentPointService points)
{
    internal async Task<PointTableChange[]> PublishAsync(Batch batch, Dictionary<PointTableDirectory.Place, Guid> addresses, PointTableProblemLog problems,
        CancellationToken token)
    {
        PointInput[] current = batch.Current.Points!;
        List<PointInput> wanted = [.. current];
        Dictionary<Guid, PointTableRow> rows = [];
        foreach (Draft draft in batch.Drafts)
        {
            PointInput after = draft.Place is null ? draft.After
                : draft.After with { AddressId = addresses.TryGetValue(draft.Place, out Guid address) ? address : null };
            rows[after.Id!.Value] = draft.Row;
            int index = draft.Before is null ? -1 : wanted.FindIndex(point => point.Id == draft.Before.Id);
            if (index < 0)
            {
                wanted.Add(after);
            }
            else
            {
                wanted[index] = after;
            }
        }
        for (int index = 0; index < wanted.Count; index++)
        {
            if (rows.TryGetValue(wanted[index].Id!.Value, out PointTableRow? row))
            {
                wanted[index] = WithFeedback(wanted[index], row, wanted, problems);
            }
        }

        PointTableChange[] changes = [.. wanted.Select(point => (point, before: current.FirstOrDefault(item => item.Id == point.Id)))
            .Where(item => item.before != item.point)
            .Select(item => new PointTableChange(item.point.Name ?? "", item.before is null,
                item.before is null ? [] : PointTableMapping.Differences(item.before, item.point)))];
        if (changes.Length > 0)
        {
            PublishInput input = batch.Current with { Points = [.. wanted] };
            OperationResult result = await points.PublishAsync(batch.Id, input, token);
            problems.Fail(result, key => PointIndex(key) is { } index && index < wanted.Count
                ? rows.GetValueOrDefault(wanted[index].Id!.Value) ?? batch.Drafts[0].Row
                : batch.Drafts[0].Row);
        }
        return changes;
    }

    private static PointInput WithFeedback(PointInput point, PointTableRow row, List<PointInput> siblings, PointTableProblemLog problems)
    {
        string name = row[Columns.Feedback];
        if (name.Length == 0)
        {
            return point;
        }
        if (name == PointTableMapping.None)
        {
            return point with { FeedbackPointId = null, FeedbackTimeoutMs = null };
        }
        PointInput[] matches = [.. siblings.Where(item => item.Name == name && item.Id != point.Id)];
        if (matches.Length == 1 || matches.Any(item => item.Id == point.FeedbackPointId))
        {
            return point with { FeedbackPointId = matches.FirstOrDefault(item => item.Id == point.FeedbackPointId)?.Id ?? matches[0].Id };
        }
        problems.Add(row, matches.Length == 0 ? $"這台設備沒有點位「{name}」可作為實際值" : $"有多個點位叫「{name}」，無法決定實際值");
        return point;
    }

    /// <summary>欄位路徑 points[3].addressId 中的 3。</summary>
    private static int? PointIndex(string key)
    {
        int close = key.IndexOf(']', StringComparison.Ordinal);
        return key.StartsWith("points[", StringComparison.Ordinal) && int.TryParse(key.AsSpan(7, close - 7), out int index) ? index : null;
    }
}
