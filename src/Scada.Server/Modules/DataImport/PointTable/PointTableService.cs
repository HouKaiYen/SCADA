using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.DataImport.DeviceImport;
using Scada.Server.Modules.EditLocks;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Realtime;
using Columns = Scada.Server.Modules.DataImport.PointTable.PointTableColumns;

namespace Scada.Server.Modules.DataImport.PointTable;

/// <summary>
/// 點表的下載與兩段式匯入。匯入在單一交易中沿用設備、位址與點位既有的服務與驗證，一次回報全部問題；
/// 有任何問題或只是預覽時整批回滾。沒有列出的設備與點位不變，也不刪除資料。
/// 上傳時試跑並暫存內容（記憶體、30 分鐘），套用時以暫存內容重新檢查。
/// </summary>
internal sealed class PointTableService(ScadaDbContext database, PointTableBatchService drafting, DeviceImportProtocols protocols,
    EquipmentPointService points, EquipmentContentReader contents, ScreenPointCache screens, PointQuota quota, IPointAlarms alarms,
    EditLockService locks, ImportStaging staging)
{
    /// <param name="Touched">有變更的設備與讀到的修訂號（新增為 null），套用前用來確認資料沒有被別人改過。</param>
    internal sealed record Outcome(IReadOnlyList<PointTableProblem> Problems, IReadOnlyList<PointTableEquipment> Equipment,
        int NewAddresses, IReadOnlyDictionary<string, int?> Touched, IReadOnlyList<Guid> EquipmentIds);

    private sealed record Preview(IReadOnlyList<PointTableRow> Rows, IReadOnlyDictionary<string, int?> Touched);

    /// <summary>把目前全部設備點位寫成點表（Excel），也是匯入的填寫格式。</summary>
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
        return SpreadsheetFile.WriteWorkbook(rows);
    }

    public async Task<PointTableImportView> CreateAsync(PointTableFile file, CancellationToken token)
    {
        Guid id = Guid.NewGuid();
        if (file.Problems.Count > 0)
        {
            return new PointTableImportView(id, "preview", file.Problems, [], 0);
        }

        Outcome outcome = await RunAsync(file.Rows, null, token);
        if (outcome.Problems.Count == 0)
        {
            staging.Keep(id, new Preview(file.Rows, outcome.Touched));
        }
        return new PointTableImportView(id, "preview", outcome.Problems, outcome.Equipment, outcome.NewAddresses);
    }

    public Task<OperationResult> ApplyAsync(Guid id, string user, string client, CancellationToken token) =>
        staging.ApplyAsync<Preview>(id, async preview =>
        {
            string? refused = null;
            Outcome outcome = await RunAsync(preview.Rows, latest =>
            {
                refused = Refusal(preview, latest, user, client);
                return refused is null;
            }, token);
            if (refused is not null)
            {
                return OperationResult.ConflictBecause("importOutdated", refused);
            }
            if (outcome.Problems.Count > 0)
            {
                return OperationResult.ConflictBecause("importOutdated", "預覽後資料已變更，這份點表不能再套用，請重新匯入。");
            }

            return OperationResult.Completed(new PointTableImportView(id, "applied", [], outcome.Equipment, outcome.NewAddresses));
        });

    /// <param name="accept">套用前以實際會變更的設備再確認一次；回傳 false 時整批放棄。null 為預覽。</param>
    public async Task<Outcome> RunAsync(IReadOnlyList<PointTableRow> rows, Func<Outcome, bool>? accept, CancellationToken token)
    {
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
            await alarms.PublishAsync();
        }
        else
        {
            await transaction.RollbackAsync(token);
        }
        database.ChangeTracker.Clear();
        return outcome;
    }

    private string? Refusal(Preview preview, Outcome latest, string user, string client)
    {
        if (latest.Touched.Count != preview.Touched.Count
            || latest.Touched.Any(item => !preview.Touched.TryGetValue(item.Key, out int? revision) || revision != item.Value))
        {
            return "預覽後設備已被修改，請重新匯入確認內容。";
        }

        HashSet<string> wanted = [.. latest.EquipmentIds.Select(item => item.ToString())];
        EditLock? holder = locks.List(EditLockKind.Equipment)
            .FirstOrDefault(item => wanted.Contains(item.Key.Id) && (item.User != user || item.Client != client));
        if (holder is null)
        {
            return null;
        }

        return holder.User == user
            ? "你正在另一個視窗編輯點表中的設備，請先在那裡完成，或在該設備按「接手編輯」後重新匯入。"
            : $"「{holder.User}」正在編輯點表中的設備，請等對方完成。";
    }

    private async Task<Outcome> ImportAsync(IReadOnlyList<PointTableRow> rows, CancellationToken token)
    {
        PointTableDirectory directory = await PointTableDirectory.LoadAsync(database, token);
        PointTableProblemLog problems = new(database);
        List<Batch> batches = [];
        foreach (IGrouping<EquipmentTarget, PointTableRow> group in rows
            .Select(row => (Row: row, Target: directory.Find(row, message => problems.Add(row, message))))
            .Where(item => item.Target is not null).GroupBy(item => item.Target!, item => item.Row).ToArray())
        {
            if (await drafting.StartAsync(group.Key, group.First(), problems, token) is { } current)
            {
                batches.Add(new Batch(current.Id, group.Key, current.Input, PointTableBatchService.Drafts(group, current.Input, directory, problems)));
            }
        }

        (Dictionary<PointTableDirectory.Place, Guid> addresses, int added) = await AddressesAsync(batches, directory, problems, token);
        List<PointTableEquipment> changed = [];
        Dictionary<string, int?> touched = [];
        List<Guid> ids = [];
        foreach (Batch batch in batches)
        {
            PointTableChange[] changes = await PublishAsync(batch, addresses, problems, token);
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
        return new Outcome([.. problems.All.OrderBy(problem => problem.Row ?? 0)], changed, added, touched, ids);
    }

    /// <summary>補齊模組上還沒有的位址（多字組的點位含後續位址），回傳全部位址與新增數量。</summary>
    private async Task<(Dictionary<PointTableDirectory.Place, Guid>, int)> AddressesAsync(List<Batch> batches,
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

    /// <summary>把一台設備的待發布點位併入現有內容、接上實際值並發布。</summary>
    private async Task<PointTableChange[]> PublishAsync(Batch batch, Dictionary<PointTableDirectory.Place, Guid> addresses, PointTableProblemLog problems,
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
            problems.Fail(result, key => PointPath.Index(key) is { } index && index < wanted.Count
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
}
