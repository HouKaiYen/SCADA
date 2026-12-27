using Scada.Server.Modules.Equipment.PointSettings;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.DeviceImport;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Screens;
using Columns = Scada.Server.Modules.Acquisition.PointTable.PointTableColumns;

namespace Scada.Server.Modules.Acquisition.PointTable;

/// <summary>
/// 點表的下載與整批匯入：在單一交易中沿用設備、位址與點位既有的服務與驗證，一次回報全部問題；
/// 有任何問題或只是預覽時整批回滾。沒有列出的設備與點位不變，也不刪除資料。
/// </summary>
internal sealed class PointTableService(ScadaDbContext database, EquipmentService equipment, EquipmentPointService points,
    EquipmentPointReader pointReader, EquipmentContentReader contents, ModbusConfigurationService modbus, ModbusAddressService addresses,
    BacnetConfigurationService bacnet, BacnetObjectService bacnetObjects, ScreenPointCache screens, PointQuota quota)
{
    private const int MaxAddressBatch = 500;

    /// <param name="Touched">有變更的設備與讀到的修訂號（新增為 null），套用前用來確認資料沒有被別人改過。</param>
    internal sealed record Outcome(IReadOnlyList<PointTableProblem> Problems, IReadOnlyList<PointTableEquipment> Equipment,
        int NewAddresses, IReadOnlyDictionary<string, int?> Touched, IReadOnlyList<Guid> EquipmentIds);

    /// <summary>一個待發布的點位；Place 為指定的位址，null 表示沿用。</summary>
    private sealed record Draft(PointTableRow Row, PointInput? Before, PointInput After, PointTableDirectory.Place? Place);
    private sealed record Batch(Guid Id, EquipmentTarget Target, PublishInput Current, List<Draft> Drafts);

    private readonly List<PointTableProblem> problems = [];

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

    /// <param name="accept">套用前以實際會變更的設備再確認一次；回傳 false 時整批放棄。null 為預覽。</param>
    public async Task<Outcome> RunAsync(IReadOnlyList<PointTableRow> rows, Func<Outcome, bool>? accept, CancellationToken token)
    {
        problems.Clear();
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        int before = await quota.BeginAsync(token);
        Outcome outcome = await ImportAsync(rows, token);
        if (outcome.Problems.Count == 0 && await quota.CheckAsync(before, token) is { } problem)
        {
            outcome = outcome with { Problems = [new PointTableProblem(null, problem)] };
        }
        if (outcome.Problems.Count == 0 && accept?.Invoke(outcome) == true)
        {
            await transaction.CommitAsync(token);
            screens.Invalidate();
        }
        else
        {
            await transaction.RollbackAsync(token);
        }
        database.ChangeTracker.Clear();
        return outcome;
    }

    private async Task<Outcome> ImportAsync(IReadOnlyList<PointTableRow> rows, CancellationToken token)
    {
        PointTableDirectory directory = await PointTableDirectory.LoadAsync(database, token);
        List<Batch> batches = [];
        foreach (IGrouping<EquipmentTarget, PointTableRow> group in rows
            .Select(row => (Row: row, Target: directory.Find(row, message => Add(row, message))))
            .Where(item => item.Target is not null).GroupBy(item => item.Target!, item => item.Row).ToArray())
        {
            if (await StartAsync(group.Key, group.First(), token) is { } current)
            {
                batches.Add(new Batch(current.Id, group.Key, current.Input, Drafts(group, current.Input, directory)));
            }
        }

        (Dictionary<PointTableDirectory.Place, Guid> addresses, int added) = await AddressesAsync(batches, directory, token);
        List<PointTableEquipment> changed = [];
        Dictionary<string, int?> touched = [];
        List<Guid> ids = [];
        foreach (Batch batch in batches)
        {
            PointTableChange[] changes = await PublishAsync(batch, addresses, token);
            if (changes.Length == 0 && batch.Target.Id is not null)
            {
                continue;
            }
            string subsystem = directory.Subsystems.First(item => item.Id == batch.Target.SubsystemId).Name;
            string? page = directory.Pages.FirstOrDefault(item => item.Id == batch.Target.PageId)?.Name;
            changed.Add(new PointTableEquipment(batch.Target.Name, subsystem, page, batch.Target.Id is null, changes));
            touched[$"{batch.Target.SubsystemId}/{batch.Target.PageId}/{batch.Target.Name}"] = batch.Target.Id is null ? null : batch.Current.Revision;
            if (batch.Target.Id is Guid existing)
            {
                ids.Add(existing);
            }
        }
        return new Outcome([.. problems.OrderBy(problem => problem.Row ?? 0)], changed, added, touched, ids);
    }

    /// <summary>讀出既有設備的內容，或先建立新設備。</summary>
    private async Task<(Guid Id, PublishInput Input)?> StartAsync(EquipmentTarget target, PointTableRow first, CancellationToken token)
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
        Fail(result, _ => first);
        return null;
    }

    private List<Draft> Drafts(IEnumerable<PointTableRow> rows, PublishInput current, PointTableDirectory directory)
    {
        List<Draft> drafts = [];
        Dictionary<object, int> seen = [];
        foreach (PointTableRow row in rows)
        {
            if (!TryMatch(row, current.Points!, out PointInput? before))
            {
                continue;
            }
            object identity = before?.Id ?? (object)row[Columns.Name];
            if (!seen.TryAdd(identity, row.Number))
            {
                Add(row, $"與第 {seen[identity]} 列是同一個點位");
                continue;
            }

            PointTableDirectory.Place? place = PlaceOf(row, before, directory);
            if (before is null && place is null)
            {
                if (row[Columns.Module].Length == 0 || row[Columns.Address].Length == 0)
                {
                    Add(row, "新增點位須填模組與位址");
                }
                continue;
            }
            drafts.Add(new Draft(row, before, PointTableMapping.Apply(row, before, place?.Area, message => Add(row, message)), place));
        }
        return drafts;
    }

    /// <summary>以點位編號或名稱找既有點位；回傳 false 表示這一列有問題。</summary>
    private bool TryMatch(PointTableRow row, PointInput[] current, out PointInput? match)
    {
        match = null;
        string name = row[Columns.Name], id = row[Columns.PointId];
        if (name.Length == 0)
        {
            Add(row, "點位名稱不可空白");
            return false;
        }
        if (id.Length > 0)
        {
            match = Guid.TryParse(id, out Guid parsed) ? current.FirstOrDefault(point => point.Id == parsed) : null;
            if (match is null)
            {
                Add(row, "這台設備沒有這個點位編號；新增點位時請把點位編號留白");
            }
            return match is not null;
        }

        PointInput[] named = [.. current.Where(point => point.Name == name)];
        if (named.Length > 1)
        {
            Add(row, $"這台設備有 {named.Length} 個點位叫「{name}」，請填點位編號");
            return false;
        }
        match = named.FirstOrDefault();
        return true;
    }

    /// <summary>一列指定的位址；沒有填或填得不正確時為 null。只填其中一格時，另一格沿用既有點位。</summary>
    private PointTableDirectory.Place? PlaceOf(PointTableRow row, PointInput? before, PointTableDirectory directory)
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
                Add(row, directory.Modules.Any(item => item.Label.StartsWith(moduleName + "（", StringComparison.Ordinal))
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
            Add(row, module.Bacnet ? $"位址「{address}」不正確，BACnet 位址的寫法如 AI-1" : $"位址「{address}」不正確，Modbus 位址的寫法如 40001");
            return null;
        }
        return new PointTableDirectory.Place(module.Id, area, offset);
    }

    /// <summary>補齊模組上還沒有的位址（多字組的點位含後續位址），回傳全部位址與新增數量。</summary>
    private async Task<(Dictionary<PointTableDirectory.Place, Guid>, int)> AddressesAsync(List<Batch> batches,
        PointTableDirectory directory, CancellationToken token)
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
                    Add(draft.Row, "位址超出範圍");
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
                Fail(await protocol.AddAsync(group.Key, rows, token), _ => group.First().Draft.Row);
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

    private async Task<PointTableChange[]> PublishAsync(Batch batch, Dictionary<PointTableDirectory.Place, Guid> addresses, CancellationToken token)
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
                wanted[index] = WithFeedback(wanted[index], row, wanted);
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
            Fail(result, key => PointIndex(key) is { } index && index < wanted.Count
                ? rows.GetValueOrDefault(wanted[index].Id!.Value) ?? batch.Drafts[0].Row
                : batch.Drafts[0].Row);
        }
        return changes;
    }

    private PointInput WithFeedback(PointInput point, PointTableRow row, List<PointInput> siblings)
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
        Add(row, matches.Length == 0 ? $"這台設備沒有點位「{name}」可作為實際值" : $"有多個點位叫「{name}」，無法決定實際值");
        return point;
    }

    private void Add(PointTableRow row, string message) => problems.Add(new PointTableProblem(row.Number, message));

    /// <summary>服務回覆失敗時記下原因並丟棄追蹤中的內容，讓後續設備繼續檢查。</summary>
    private void Fail(OperationResult result, Func<string, PointTableRow> rowOf)
    {
        if (result.Status is OperationStatus.Completed or OperationStatus.Created)
        {
            return;
        }
        database.ChangeTracker.Clear();
        if (result.Data is ValidationFailure failure)
        {
            foreach ((string key, string[] messages) in failure.ToDictionary())
            {
                foreach (string message in messages)
                {
                    Add(rowOf(key), message);
                }
            }
            return;
        }
        Add(rowOf(""), result.Data is ConflictInfo conflict ? conflict.Message : "內容不正確");
    }

    /// <summary>欄位路徑 points[3].addressId 中的 3。</summary>
    private static int? PointIndex(string key)
    {
        int close = key.IndexOf(']', StringComparison.Ordinal);
        return key.StartsWith("points[", StringComparison.Ordinal) && int.TryParse(key.AsSpan(7, close - 7), out int index) ? index : null;
    }
}
