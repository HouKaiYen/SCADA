using Scada.Server.Modules.Energy.Meters;
using Scada.Server.Modules.Energy.Tariffs;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;

namespace Scada.Server.Modules.Energy.Usage;

/// <summary>SubjectIds 為 null 代表尚未選過（由畫面套用預設）；TotalId 為 null 代表不指定總表。</summary>
internal sealed record MeterComparisonValue(Guid[]? SubjectIds, Guid? TotalId);

internal sealed class MeterComparisonService(ScadaDbContext database, TariffBilling billing)
{
    public async Task<OperationResult> GetAsync(string username, string kind, CancellationToken token)
    {
        if (!MeterCatalog.IsKind(kind))
        {
            return OperationResult.Invalid;
        }

        MeterComparison? saved = await database.Set<MeterComparison>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Username == username && item.Kind == kind, token);
        if (saved is null)
        {
            return OperationResult.Completed(new MeterComparisonValue(null, null));
        }

        List<MeterComparisonSubject> subjects = await database.Set<MeterComparisonSubject>().AsNoTracking()
            .Where(item => item.Username == username && item.Kind == kind)
            .OrderBy(item => item.Position).ToListAsync(token);
        return OperationResult.Completed(new MeterComparisonValue(
            [.. subjects.Select(item => item.EquipmentId ?? item.VirtualMeterId!.Value)],
            saved.TotalEquipmentId ?? saved.TotalVirtualMeterId));
    }

    public async Task<OperationResult> SaveAsync(string username, string kind, MeterComparisonValue input,
        CancellationToken token)
    {
        if (!MeterCatalog.IsKind(kind))
        {
            return OperationResult.Invalid;
        }

        Dictionary<Guid, MeterSubject> known = (await billing.SubjectsAsync(kind, token)).ToDictionary(item => item.Id);
        ValidationFailure failure = new();
        if (input.SubjectIds is null || !input.SubjectIds.All(known.ContainsKey))
        {
            failure.Add("subjectIds", "比較對象不存在或類型不符");
        }

        if (input.TotalId is Guid chosen && !known.ContainsKey(chosen))
        {
            failure.Add("totalId", "總表不存在或類型不符");
        }

        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        MeterSubject? total = input.TotalId is Guid id ? known[id] : null;
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        // 整份覆寫，比較對象隨主檔連帶刪除
        await database.Set<MeterComparison>().Where(item => item.Username == username && item.Kind == kind)
            .ExecuteDeleteAsync(token);
        database.Add(new MeterComparison
        {
            Username = username,
            Kind = kind,
            TotalEquipmentId = total is { Virtual: false } ? total.Id : null,
            TotalVirtualMeterId = total is { Virtual: true } ? total.Id : null
        });
        database.AddRange(input.SubjectIds!.Distinct().Select((subject, position) => new MeterComparisonSubject
        {
            Username = username,
            Kind = kind,
            Position = position,
            EquipmentId = known[subject].Virtual ? null : subject,
            VirtualMeterId = known[subject].Virtual ? subject : null
        }));
        if (!await DatabaseWrites.TrySaveAsync(database, token))
        {
            return OperationResult.Conflict;
        }

        await transaction.CommitAsync(token);
        return await GetAsync(username, kind, token);
    }
}
