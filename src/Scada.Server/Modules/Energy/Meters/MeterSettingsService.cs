using Scada.Server.Modules.Points;
using Scada.Server.Modules.Energy.Tariffs;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;

namespace Scada.Server.Modules.Energy.Meters;

internal sealed record SamplingDefaultsInput(int Revision, int? PeriodSec, double? ChangeBy);

internal sealed record SamplingDefaultsView(int Revision, int PeriodSec, double ChangeBy);

internal sealed record TariffSettingsInput(int Revision, Guid? BillingId, int? Caliber, string[]? ShownPlanIds);

/// <summary>BillingId 為工程人員指定的計費表；EffectiveBillingId 為實際採用的表（未指定時的預設）。</summary>
internal sealed record TariffSettingsView(int Revision, Guid? BillingId, Guid? EffectiveBillingId, int? Caliber,
    string[] ShownPlanIds);

internal sealed record CardOrderInput(int Revision, Guid[]? EquipmentIds);

internal sealed record CardOrderView(int Revision, Guid[] EquipmentIds);

/// <summary>能源管理的案場工程設定。</summary>
internal sealed class MeterSettingsService(ScadaDbContext database, MeterSubjectReader meterSubjects)
{
    public async Task<SamplingDefaultsView> SamplingAsync(CancellationToken token)
    {
        MeterSamplingDefaults? saved = await database.Set<MeterSamplingDefaults>().AsNoTracking().SingleOrDefaultAsync(token);
        return saved is null
            ? new(0, (int)HistorySampling.Default.Period.TotalSeconds, HistorySampling.Default.ChangeBy)
            : new(saved.Revision, saved.PeriodSec, saved.ChangeBy);
    }

    public async Task<OperationResult> SaveSamplingAsync(SamplingDefaultsInput input, CancellationToken token)
    {
        ValidationFailure failure = new();
        if (input.PeriodSec is not int period || !HistorySampling.IsPeriod(period))
        {
            failure.Add("periodSec", $"儲存週期須為 {HistorySampling.MinPeriodSec} 到 {HistorySampling.MaxPeriodSec} 秒的整數");
        }

        if (input.ChangeBy is not double changeBy || !double.IsFinite(changeBy) || changeBy < 0)
        {
            failure.Add("changeBy", "變化門檻須為 0 或正數");
        }

        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        MeterSamplingDefaults? saved = await database.Set<MeterSamplingDefaults>().SingleOrDefaultAsync(token);
        if ((saved?.Revision ?? 0) != input.Revision)
        {
            return OperationResult.Conflict;
        }

        if (saved is null)
        {
            saved = new MeterSamplingDefaults();
            database.Add(saved);
        }

        saved.PeriodSec = input.PeriodSec!.Value;
        saved.ChangeBy = input.ChangeBy!.Value;
        saved.Revision = input.Revision + 1;
        return await DatabaseWrites.TrySaveAsync(database, token)
            ? OperationResult.Completed(await SamplingAsync(token))
            : OperationResult.Conflict;
    }

    public async Task<OperationResult> TariffAsync(string kind, CancellationToken token)
    {
        if (!MeterCatalog.IsKind(kind))
        {
            return OperationResult.Invalid;
        }

        TariffSettings? saved = await database.Set<TariffSettings>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Kind == kind, token);
        string[] shown = saved is null
            ? TariffCatalog.DefaultShown(kind)
            : await database.Set<TariffShownPlan>().Where(item => item.Kind == kind).Select(item => item.PlanId)
                .ToArrayAsync(token);
        return OperationResult.Completed(new TariffSettingsView(saved?.Revision ?? 0,
            saved?.BillingEquipmentId ?? saved?.BillingVirtualMeterId,
            (await meterSubjects.BillingAsync(kind, token))?.Id,
            kind == MeterCatalog.Water ? saved?.Caliber ?? TariffCatalog.DefaultCaliber : null,
            [.. TariffCatalog.Plans(kind).Intersect(shown)]));
    }

    public async Task<OperationResult> SaveTariffAsync(string kind, TariffSettingsInput input, CancellationToken token)
    {
        if (!MeterCatalog.IsKind(kind))
        {
            return OperationResult.Invalid;
        }

        ValidationFailure failure = new();
        if (input.ShownPlanIds is null || input.ShownPlanIds.Any(plan => !TariffCatalog.Plans(kind).Contains(plan)))
        {
            failure.Add("shownPlanIds", "有不存在的計價方案");
        }

        bool water = kind == MeterCatalog.Water;
        if (water ? input.Caliber is not int caliber || !TariffCatalog.Calibers.Contains(caliber) : input.Caliber is not null)
        {
            failure.Add("caliber", water ? "請選擇水表口徑" : "電表沒有口徑");
        }

        MeterSubject? subject = input.BillingId is Guid id
            ? (await meterSubjects.ListAsync(kind, token)).FirstOrDefault(item => item.Id == id)
            : null;
        if (input.BillingId is not null && subject is null)
        {
            failure.Add("billingId", "計費表不存在或類型不符");
        }

        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        TariffSettings? saved = await database.Set<TariffSettings>().FindAsync([kind], token);
        if ((saved?.Revision ?? 0) != input.Revision)
        {
            return OperationResult.Conflict;
        }

        if (saved is null)
        {
            saved = new TariffSettings { Kind = kind };
            database.Add(saved);
        }

        saved.BillingEquipmentId = subject is { Virtual: false } ? subject.Id : null;
        saved.BillingVirtualMeterId = subject is { Virtual: true } ? subject.Id : null;
        saved.Caliber = input.Caliber;
        saved.Revision = input.Revision + 1;

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        await database.Set<TariffShownPlan>().Where(item => item.Kind == kind).ExecuteDeleteAsync(token);
        database.AddRange(input.ShownPlanIds!.Distinct().Select(plan => new TariffShownPlan { Kind = kind, PlanId = plan }));
        if (!await DatabaseWrites.TrySaveAsync(database, token))
        {
            return OperationResult.Conflict;
        }

        await transaction.CommitAsync(token);
        return await TariffAsync(kind, token);
    }

    public async Task<OperationResult> CardOrderAsync(string kind, CancellationToken token)
    {
        if (!MeterCatalog.IsKind(kind))
        {
            return OperationResult.Invalid;
        }

        MeterCardOrder? order = await database.Set<MeterCardOrder>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Kind == kind, token);
        Guid[] ids = await database.Set<MeterCardPosition>().Where(item => item.Kind == kind)
            .OrderBy(item => item.Position).Select(item => item.EquipmentId).ToArrayAsync(token);
        return OperationResult.Completed(new CardOrderView(order?.Revision ?? 0, ids));
    }

    public async Task<OperationResult> SaveCardOrderAsync(string kind, CardOrderInput input, CancellationToken token)
    {
        if (!MeterCatalog.IsKind(kind))
        {
            return OperationResult.Invalid;
        }

        Guid[] ids = input.EquipmentIds ?? [];
        HashSet<Guid> meters = [.. (await MeterListReader.ReadAsync(database, token))
            .Where(item => item.Kind == kind).Select(item => item.EquipmentId)];
        if (input.EquipmentIds is null || ids.Distinct().Count() != ids.Length || !ids.All(meters.Contains))
        {
            ValidationFailure failure = new();
            failure.Add("equipmentIds", "順序須為不重複的現有水電表");
            return OperationResult.Rejected(failure);
        }

        MeterCardOrder? order = await database.Set<MeterCardOrder>().FindAsync([kind], token);
        if ((order?.Revision ?? 0) != input.Revision)
        {
            return OperationResult.Conflict;
        }

        if (order is null)
        {
            order = new MeterCardOrder { Kind = kind };
            database.Add(order);
        }

        order.Revision = input.Revision + 1;

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        // 改過類型的表可能還留在另一類的順序中
        await database.Set<MeterCardPosition>().Where(item => item.Kind == kind || ids.Contains(item.EquipmentId))
            .ExecuteDeleteAsync(token);
        database.AddRange(ids.Select((id, position) =>
            new MeterCardPosition { EquipmentId = id, Kind = kind, Position = position }));
        if (!await DatabaseWrites.TrySaveAsync(database, token))
        {
            return OperationResult.Conflict;
        }

        await transaction.CommitAsync(token);
        return await CardOrderAsync(kind, token);
    }
}
