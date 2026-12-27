using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Equipment.PointSettings;
using Columns = Scada.Server.Modules.Acquisition.PointTable.PointTableColumns;

namespace Scada.Server.Modules.Acquisition.PointTable;

/// <summary>一個待發布的點位；Place 為指定的位址，null 表示沿用。</summary>
internal sealed record Draft(PointTableRow Row, PointInput? Before, PointInput After, PointTableDirectory.Place? Place);
internal sealed record Batch(Guid Id, EquipmentTarget Target, PublishInput Current, List<Draft> Drafts);

/// <summary>把點表的列對照到既有設備與點位（沒有的設備先建立），整理成待發布的內容。</summary>
internal sealed class PointTableBatchService(EquipmentService equipment, EquipmentPointReader pointReader)
{
    /// <summary>讀出既有設備的內容，或先建立新設備。</summary>
    internal async Task<(Guid Id, PublishInput Input)?> StartAsync(EquipmentTarget target, PointTableRow first, PointTableProblemLog problems, CancellationToken token)
    {
        if (target.Id is Guid existing)
        {
            return await pointReader.ReadForEditAsync(existing, token) is { } input ? (existing, input) : null;
        }

        OperationResult result = await equipment.CreateAsync(
            new EquipmentService.Create(Guid.NewGuid(), target.Name, target.SubsystemId, target.PageId), token);
        if (result.Status == OperationStatus.Created && result.Data is EquipmentService.Summary added)
        {
            return (added.Id, new PublishInput(added.Revision, null, [], []));
        }
        problems.Fail(result, _ => first);
        return null;
    }

    internal static List<Draft> Drafts(IEnumerable<PointTableRow> rows, PublishInput current, PointTableDirectory directory, PointTableProblemLog problems)
    {
        List<Draft> drafts = [];
        Dictionary<object, int> seen = [];
        foreach (PointTableRow row in rows)
        {
            if (!TryMatch(row, current.Points!, problems, out PointInput? before))
            {
                continue;
            }
            object identity = before?.Id ?? (object)row[Columns.Name];
            if (!seen.TryAdd(identity, row.Number))
            {
                problems.Add(row, $"與第 {seen[identity]} 列是同一個點位");
                continue;
            }

            PointTableDirectory.Place? place = PlaceOf(row, before, directory, problems);
            if (before is null && place is null)
            {
                if (row[Columns.Module].Length == 0 || row[Columns.Address].Length == 0)
                {
                    problems.Add(row, "新增點位須填模組與位址");
                }
                continue;
            }
            drafts.Add(new Draft(row, before, PointTableMapping.Apply(row, before, place?.Area, message => problems.Add(row, message)), place));
        }
        return drafts;
    }

    /// <summary>以點位編號或名稱找既有點位；回傳 false 表示這一列有問題。</summary>
    private static bool TryMatch(PointTableRow row, PointInput[] current, PointTableProblemLog problems, out PointInput? match)
    {
        match = null;
        string name = row[Columns.Name], id = row[Columns.PointId];
        if (name.Length == 0)
        {
            problems.Add(row, "點位名稱不可空白");
            return false;
        }
        if (id.Length > 0)
        {
            match = Guid.TryParse(id, out Guid parsed) ? current.FirstOrDefault(point => point.Id == parsed) : null;
            if (match is null)
            {
                problems.Add(row, "這台設備沒有這個點位編號；新增點位時請把點位編號留白");
            }
            return match is not null;
        }

        PointInput[] named = [.. current.Where(point => point.Name == name)];
        if (named.Length > 1)
        {
            problems.Add(row, $"這台設備有 {named.Length} 個點位叫「{name}」，請填點位編號");
            return false;
        }
        match = named.FirstOrDefault();
        return true;
    }

    /// <summary>一列指定的位址；沒有填或填得不正確時為 null。只填其中一格時，另一格沿用既有點位。</summary>
    private static PointTableDirectory.Place? PlaceOf(PointTableRow row, PointInput? before, PointTableDirectory directory, PointTableProblemLog problems)
    {
        string moduleName = row[Columns.Module], address = row[Columns.Address];
        if (moduleName.Length == 0 && address.Length == 0)
        {
            return null;
        }

        PointTableDirectory.Place? current = before?.AddressId is Guid known ? directory.Addresses.GetValueOrDefault(known) : null;
        PointTableDirectory.Module? module = moduleName.Length == 0
            ? directory.Modules.FirstOrDefault(item => item.Id == current?.ModuleId)
            : directory.Modules.FirstOrDefault(item => item.Label == moduleName);
        if (module is null)
        {
            if (moduleName.Length > 0)
            {
                problems.Add(row, directory.Modules.Any(item => item.Label.StartsWith(moduleName + "（", StringComparison.Ordinal))
                    ? $"有多個模組叫「{moduleName}」，請用下載點表中的完整寫法"
                    : $"沒有模組「{moduleName}」，請先在「通訊連線」新增");
            }
            return null;
        }
        if (address.Length == 0)
        {
            return current is null ? null : current with { ModuleId = module.Id };
        }
        if (PointTableAddress.Parse(address, module.Bacnet) is not var (area, offset))
        {
            problems.Add(row, module.Bacnet ? $"位址「{address}」不正確，BACnet 位址的寫法如 AI-1" : $"位址「{address}」不正確，Modbus 位址的寫法如 40001");
            return null;
        }
        return new PointTableDirectory.Place(module.Id, area, offset);
    }
}
