using Scada.Server.Modules.Realtime;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Licensing;

namespace Scada.Server.Modules.DataImport.PointTable;

/// <summary>
/// 點表的整批匯入：在單一交易中沿用設備、位址與點位既有的服務與驗證，一次回報全部問題；
/// 有任何問題或只是預覽時整批回滾。沒有列出的設備與點位不變，也不刪除資料。
/// </summary>
internal sealed class PointTableService(ScadaDbContext database, PointTableBatchService drafting, PointTableAddressService addressing,
    PointTablePublishService publishing, ScreenPointCache screens, PointQuota quota,
    IPointAlarms alarms)
{
    /// <param name="Touched">有變更的設備與讀到的修訂號（新增為 null），套用前用來確認資料沒有被別人改過。</param>
    internal sealed record Outcome(IReadOnlyList<PointTableProblem> Problems, IReadOnlyList<PointTableEquipment> Equipment,
        int NewAddresses, IReadOnlyDictionary<string, int?> Touched, IReadOnlyList<Guid> EquipmentIds);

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

        (Dictionary<PointTableDirectory.Place, Guid> addresses, int added) = await addressing.AddressesAsync(batches, directory, problems, token);
        List<PointTableEquipment> changed = [];
        Dictionary<string, int?> touched = [];
        List<Guid> ids = [];
        foreach (Batch batch in batches)
        {
            PointTableChange[] changes = await publishing.PublishAsync(batch, addresses, problems, token);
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
}
