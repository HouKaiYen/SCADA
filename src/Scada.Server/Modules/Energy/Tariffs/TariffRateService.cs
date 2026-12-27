using Scada.Server.Modules.Energy.Meters;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Energy.Tariffs;

internal sealed record TariffRateVersionInput(int Revision, DateOnly? EffectiveFrom, Dictionary<string, decimal>? Rates);

internal sealed record TariffRateVersionView(Guid Id, DateOnly EffectiveFrom, Dictionary<string, decimal> Rates);

/// <summary>Versions 依生效日期由舊到新。</summary>
internal sealed record TariffPlanView(string Id, int Revision, TariffRateVersionView[] Versions);

/// <summary>計價方案的費率版本。</summary>
internal sealed class TariffRateService(ScadaDbContext database)
{
    private const decimal AmountLimit = 100_000_000m;
    private static readonly DateOnly Earliest = new(2000, 1, 1);
    private static readonly DateOnly Latest = new(2100, 12, 31);

    public async Task<TariffPlanView[]> ListAsync(CancellationToken token)
    {
        Dictionary<string, int> revisions = await database.Set<TariffRatePlan>().AsNoTracking()
            .ToDictionaryAsync(item => item.PlanId, item => item.Revision, token);
        ILookup<string, TariffRateVersion> versions = (await database.Set<TariffRateVersion>().AsNoTracking()
            .Include(item => item.Rates).OrderBy(item => item.EffectiveFrom).ToListAsync(token))
            .ToLookup(item => item.PlanId);
        return [.. TariffCatalog.AllPlans.Select(plan =>
            View(plan, revisions.GetValueOrDefault(plan), versions[plan].DefaultIfEmpty(BuiltInVersion(plan))))];
    }

    /// <summary>versionId 為 null 時新增版本，否則修改該版本。</summary>
    public async Task<OperationResult> SaveAsync(string planId, Guid? versionId, TariffRateVersionInput input,
        CancellationToken token)
    {
        if (TariffCatalog.RateItems(planId) is not { } items)
        {
            return OperationResult.Missing;
        }

        (TariffRatePlan plan, List<TariffRateVersion> versions) = await LoadAsync(planId, token);
        TariffRateVersion? version = versions.FirstOrDefault(item => item.Id == versionId);
        if (versionId is not null && version is null)
        {
            return OperationResult.Missing;
        }

        if (plan.Revision != input.Revision)
        {
            return OperationResult.Conflict;
        }

        ValidationFailure failure = Validate(input, items, versions.Where(item => item != version));
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        if (version is null)
        {
            version = new TariffRateVersion { Id = Guid.NewGuid(), PlanId = planId };
            database.Add(version);
            versions.Add(version);
        }

        version.EffectiveFrom = input.EffectiveFrom!.Value;
        foreach (string item in items)
        {
            TariffRate? rate = version.Rates.FirstOrDefault(entry => entry.Item == item);
            if (rate is null)
            {
                version.Rates.Add(new TariffRate { VersionId = version.Id, Item = item, Amount = input.Rates![item] });
            }
            else
            {
                rate.Amount = input.Rates![item];
            }
        }

        OperationResult result = await CompleteAsync(plan, versions, token);
        return versionId is null && result.Status == OperationStatus.Completed
            ? OperationResult.Created(result.Data!)
            : result;
    }

    public async Task<OperationResult> DeleteAsync(string planId, Guid versionId, int revision, CancellationToken token)
    {
        if (TariffCatalog.RateItems(planId) is null)
        {
            return OperationResult.Missing;
        }

        (TariffRatePlan plan, List<TariffRateVersion> versions) = await LoadAsync(planId, token);
        if (versions.FirstOrDefault(item => item.Id == versionId) is not { } version)
        {
            return OperationResult.Missing;
        }

        if (plan.Revision != revision)
        {
            return OperationResult.Conflict;
        }

        if (versions.Count == 1)
        {
            ValidationFailure failure = new();
            failure.Add("", "每個方案至少要保留一個版本");
            return OperationResult.Rejected(failure);
        }

        database.Remove(version);
        versions.Remove(version);
        return await CompleteAsync(plan, versions, token);
    }

    private async Task<(TariffRatePlan Plan, List<TariffRateVersion> Versions)> LoadAsync(string planId,
        CancellationToken token)
    {
        TariffRatePlan? plan = await database.Set<TariffRatePlan>().SingleOrDefaultAsync(item => item.PlanId == planId, token);
        List<TariffRateVersion> versions = await database.Set<TariffRateVersion>().Include(item => item.Rates)
            .Where(item => item.PlanId == planId).ToListAsync(token);
        if (plan is null)
        {
            plan = new TariffRatePlan { PlanId = planId };
            database.Add(plan);
        }

        if (versions.Count == 0)
        {
            TariffRateVersion version = BuiltInVersion(planId);
            database.Add(version);
            versions.Add(version);
        }

        return (plan, versions);
    }

    /// <summary>
    /// 退回較舊的設定版本後可能沒有後來新增的方案，以內建費率補上。
    /// 識別碼由方案代碼算出，讀取時顯示的版本到修改時仍是同一個。
    /// </summary>
    private static TariffRateVersion BuiltInVersion(string planId)
    {
        Guid id = new(SHA256.HashData(Encoding.UTF8.GetBytes($"tariff-built-in:{planId}")).AsSpan(0, 16));
        return new TariffRateVersion
        {
            Id = id,
            PlanId = planId,
            EffectiveFrom = TariffBuiltInRates.EffectiveFrom,
            Rates = [.. TariffBuiltInRates.Plans[planId].Select(rate =>
                new TariffRate { VersionId = id, Item = rate.Item, Amount = rate.Amount })]
        };
    }

    /// <summary>方案的修訂號加一後儲存；同時有人修改同一方案時回報衝突。</summary>
    private async Task<OperationResult> CompleteAsync(TariffRatePlan plan, List<TariffRateVersion> versions,
        CancellationToken token)
    {
        plan.Revision++;
        if (!await DatabaseWrites.TrySaveAsync(database, token))
        {
            return OperationResult.Conflict;
        }

        TariffPlanView view = View(plan.PlanId, plan.Revision, versions.OrderBy(item => item.EffectiveFrom));
        return OperationResult.Completed(view);
    }

    private static ValidationFailure Validate(TariffRateVersionInput input, string[] items,
        IEnumerable<TariffRateVersion> others)
    {
        ValidationFailure failure = new();
        if (input.EffectiveFrom is not DateOnly date || date < Earliest || date > Latest)
        {
            failure.Add("effectiveFrom", $"請填寫 {Earliest:yyyy/MM/dd} 到 {Latest:yyyy/MM/dd} 之間的生效日期");
        }
        else if (others.Any(item => item.EffectiveFrom == date))
        {
            failure.Add("effectiveFrom", "這個方案已有相同生效日期的版本");
        }

        Dictionary<string, decimal> rates = input.Rates ?? [];
        if (rates.Keys.Except(items).Any())
        {
            failure.Add("rates", "有這個方案沒有的單價項目");
        }

        foreach (string item in items)
        {
            if (!rates.TryGetValue(item, out decimal amount))
            {
                failure.Add($"rates.{item}", "請填寫單價");
            }
            else if (amount < 0)
            {
                failure.Add($"rates.{item}", "單價不可為負");
            }
            else if (amount >= AmountLimit || decimal.Round(amount, 4) != amount)
            {
                failure.Add($"rates.{item}", "單價須小於一億且最多 4 位小數");
            }
        }

        return failure;
    }

    private static TariffPlanView View(string planId, int revision, IEnumerable<TariffRateVersion> versions) =>
        new(planId, revision, [.. versions.Select(version => new TariffRateVersionView(version.Id, version.EffectiveFrom,
            RatesOf(planId, version)))]);

    /// <summary>退回較舊的設定版本後可能缺少後來新增的單價項目，以內建金額補上。</summary>
    private static Dictionary<string, decimal> RatesOf(string planId, TariffRateVersion version)
    {
        Dictionary<string, decimal> saved = version.Rates.ToDictionary(rate => rate.Item, rate => rate.Amount);
        return TariffBuiltInRates.Plans[planId].ToDictionary(rate => rate.Item,
            rate => saved.GetValueOrDefault(rate.Item, rate.Amount));
    }
}
