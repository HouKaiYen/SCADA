using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.DataImport.DeviceImport;
using Scada.Server.Database;

namespace Scada.Server.Modules.DataImport.PointTable;

/// <summary>匯入時在通訊模組上建立缺少的通訊位址。</summary>
internal sealed class PointTableAddressService(ScadaDbContext database, ModbusConfigurationService modbus, ModbusAddressService addresses,
    BacnetConfigurationService bacnet, BacnetObjectService bacnetObjects)
{
    private const int MaxAddressBatch = 500;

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
            DeviceImportProtocol protocol = directory.Modules.Single(module => module.Id == group.Key).Bacnet
                ? new BacnetImportProtocol(database, bacnet, bacnetObjects)
                : new ModbusImportProtocol(database, modbus, addresses);
            Dictionary<PointTableDirectory.Place, string> missing = [];
            foreach ((Draft draft, string name) in group)
            {
                int words = protocol.Words(draft.After.Decode!);
                if (!protocol.Accepts(new ImportPoint(draft.Place!.Area, draft.Place.Offset, null, draft.After)))
                {
                    problems.Add(draft.Row, "位址超出範圍");
                    continue;
                }
                for (int word = 0; word < words; word++)
                {
                    PointTableDirectory.Place place = draft.Place with { Offset = draft.Place.Offset + word };
                    if (!known.ContainsKey(place))
                    {
                        string note = $"{name} {draft.After.Name}";
                        missing[place] = word == 0 ? note[..Math.Min(note.Length, 200)] : missing.GetValueOrDefault(place, "");
                    }
                }
            }
            foreach ((string Area, int Offset, string Note)[] rows in missing
                .Select(item => (item.Key.Area, item.Key.Offset, item.Value)).Chunk(MaxAddressBatch))
            {
                problems.Fail(await protocol.AddAsync(group.Key, rows, token), _ => group.First().Draft.Row);
            }
            if (missing.Count > 0)
            {
                added += missing.Count;
                foreach (((string area, int offset), Guid id) in await protocol.AddressesAsync(group.Key, token))
                {
                    known[new PointTableDirectory.Place(group.Key, area, offset)] = id;
                }
            }
        }
        return (known, added);
    }
}
