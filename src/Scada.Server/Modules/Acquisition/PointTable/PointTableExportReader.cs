using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Equipment.PointSettings;
using Columns = Scada.Server.Modules.Acquisition.PointTable.PointTableColumns;

namespace Scada.Server.Modules.Acquisition.PointTable;

/// <summary>把目前全部設備點位寫成點表（Excel），也是匯入的填寫格式。</summary>
internal sealed class PointTableExportReader(ScadaDbContext database, EquipmentContentReader contents)
{
    public async Task<byte[]> DownloadAsync(CancellationToken token)
    {
        PointTableDirectory directory = await PointTableDirectory.LoadAsync(database, token);
        List<string[]> rows = [[.. Columns.All]];
        IReadOnlyDictionary<Guid, EquipmentContent> all = await contents.ReadAsync([.. directory.Equipment.Select(item => item.Id)], token);
        foreach ((string subsystemId, string subsystem) in directory.Subsystems)
        {
            foreach (EquipmentItem item in directory.Equipment.Where(item => item.SubsystemId == subsystemId)
                .OrderBy(item => directory.Pages.FirstOrDefault(page => page.Id == item.PageId)?.SortOrder ?? -1))
            {
                List<PointInput> current = all[item.Id].Points;
                foreach (PointInput point in current)
                {
                    Dictionary<string, string> cells = PointTableMapping.Describe(point);
                    cells[Columns.Subsystem] = subsystem;
                    cells[Columns.Page] = directory.Pages.FirstOrDefault(page => page.Id == item.PageId)?.Name ?? "";
                    cells[Columns.Equipment] = item.Name;
                    cells[Columns.Feedback] = current.FirstOrDefault(other => other.Id == point.FeedbackPointId)?.Name ?? "";
                    if (point.AddressId is Guid address && directory.Addresses.TryGetValue(address, out PointTableDirectory.Place? place)
                        && directory.Modules.FirstOrDefault(module => module.Id == place.ModuleId) is { } owner)
                    {
                        cells[Columns.Module] = owner.Label;
                        cells[Columns.Address] = directory.Format(place);
                    }
                    rows.Add([.. Columns.All.Select(column => cells.GetValueOrDefault(column, ""))]);
                }
            }
        }
        return Points.SpreadsheetFile.WriteWorkbook(rows);
    }
}
