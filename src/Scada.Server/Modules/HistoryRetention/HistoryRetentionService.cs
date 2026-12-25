using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.HistoryRetention;

internal sealed record HistoryRetentionView(int Revision, int PointYears, int EnergyYears);

/// <summary><c>ConfirmRemoval</c> 為 true 表示使用者已確認縮短期限會永久刪除讀值。</summary>
internal sealed record HistoryRetentionInput(int Revision, int? PointYears, int? EnergyYears, bool? ConfirmRemoval = null);

/// <summary>歷史讀值保存期限的讀取與儲存。</summary>
internal sealed class HistoryRetentionService(ScadaDbContext database, HistoryRetentionWorker worker)
{
    public async Task<HistoryRetentionView> ReadAsync(CancellationToken token) =>
        ToView(await database.Set<HistoryRetentionSettings>().AsNoTracking().SingleOrDefaultAsync(token) ?? new());

    public async Task<OperationResult> SaveAsync(HistoryRetentionInput input, CancellationToken token)
    {
        ValidationFailure failure = new();
        Check(failure, "pointYears", input.PointYears);
        Check(failure, "energyYears", input.EnergyYears);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        HistoryRetentionSettings? saved = await database.Set<HistoryRetentionSettings>().SingleOrDefaultAsync(token);
        if ((saved?.Revision ?? 0) != input.Revision)
        {
            return OperationResult.Conflict;
        }

        if (saved is null)
        {
            saved = new HistoryRetentionSettings();
            database.Add(saved);
        }

        if (input.ConfirmRemoval != true && (input.PointYears < saved.PointYears || input.EnergyYears < saved.EnergyYears))
        {
            return OperationResult.ConflictBecause("retentionShortened", "縮短保存期限會永久刪除較早的讀值，請確認後再儲存。");
        }

        saved.PointYears = input.PointYears!.Value;
        saved.EnergyYears = input.EnergyYears!.Value;
        saved.Revision++;
        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateException error) when (error is DbUpdateConcurrencyException
            || error.InnerException is Npgsql.PostgresException { SqlState: Npgsql.PostgresErrorCodes.UniqueViolation })
        {
            return OperationResult.Conflict;
        }

        worker.RunSoon();
        return OperationResult.Completed(ToView(saved));
    }

    private static HistoryRetentionView ToView(HistoryRetentionSettings settings) =>
        new(settings.Revision, settings.PointYears, settings.EnergyYears);

    private static void Check(ValidationFailure failure, string field, int? years)
    {
        if (years is not (>= HistoryRetentionSettings.MinYears and <= HistoryRetentionSettings.MaxYears))
        {
            failure.Add(field, $"請輸入 {HistoryRetentionSettings.MinYears} 到 {HistoryRetentionSettings.MaxYears} 年");
        }
    }
}
