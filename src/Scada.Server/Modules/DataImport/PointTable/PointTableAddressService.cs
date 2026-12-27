using Scada.Server.Modules.DataImport.DeviceImport;

namespace Scada.Server.Modules.DataImport.PointTable;

/// <summary>匯入時在通訊模組上建立缺少的通訊位址。</summary>
internal sealed class PointTableAddressService(DeviceImportProtocols protocols)
{
    /// <summary>補齊模組上還沒有的位址（多字組的點位含後續位址），回傳全部位址與新增數量。</summary>
    internal async Task<(Dictionary<PointTableDirectory.Place, Guid>, int)> AddressesAsync(List<Batch> batches,
        PointTableDirectory directory, PointTableProblemLog problems, CancellationToken token)
    {
        Dictionary<PointTableDirectory.Place, Guid> known = directory.Addresses.ToDictionary(item => item.Value, item => item.Key);
        int added = 0;
        foreach (IGrouping<Guid, (Draft Draft, string Equipment)> group in batches
            .SelectMany(batch => batch.Drafts.Where(draft => draft.Place is not null).Select(draft => (draft, batch.Target.Name)))
            .GroupBy(item => item.draft.Place!.ModuleId).ToArray())
        {
            DeviceImportProtocol protocol = protocols.For(directory.Modules.Single(module => module.Id == group.Key).Bacnet);
            Dictionary<(string Area, int Offset), string> notes = [];
            foreach ((Draft draft, string name) in group)
            {
                if (!protocol.Accepts(new ImportPoint(draft.Place!.Area, draft.Place.Offset, null, draft.After)))
                {
                    problems.Add(draft.Row, "位址超出範圍");
                    continue;
                }
                protocol.Occupy(notes, draft.Place.Area, draft.Place.Offset, draft.After.Decode!, $"{name} {draft.After.Name}");
            }
            KeyValuePair<(string Area, int Offset), string>[] missing = [.. notes.Where(item =>
                !known.ContainsKey(new PointTableDirectory.Place(group.Key, item.Key.Area, item.Key.Offset)))];
            await protocol.AddInBatchesAsync(group.Key, missing, added =>
            {
                problems.Fail(added, _ => group.First().Draft.Row);
                return true;
            }, token);
            if (missing.Length > 0)
            {
                added += missing.Length;
                foreach (((string area, int offset), Guid id) in await protocol.AddressesAsync(group.Key, token))
                {
                    known[new PointTableDirectory.Place(group.Key, area, offset)] = id;
                }
            }
        }
        return (known, added);
    }
}
