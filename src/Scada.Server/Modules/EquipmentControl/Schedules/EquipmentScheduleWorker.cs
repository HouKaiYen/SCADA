using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed partial class EquipmentScheduleWorker(IServiceScopeFactory scopes, IConfiguration configuration,
    IEquipmentControl control, TimeProvider clock, ILogger<EquipmentScheduleWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        DateTimeOffset startedAt = clock.GetUtcNow();
        using PeriodicTimer timer = new(TimeSpan.FromSeconds(1), clock);
        do
        {
            try
            {
                await PollAsync(startedAt, stoppingToken);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                LogProcessingFailed(logger, error);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task PollAsync(DateTimeOffset startedAt, CancellationToken token)
    {
        IConfigurationSection[] settings = configuration.GetSection("EquipmentControl:Schedules").GetChildren().ToArray();
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        await using Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction claim = await database.Database.BeginTransactionAsync(token);
        // A schedule edit or disable can take effect before or after a claim, never during it.
        await database.Database.ExecuteSqlRawAsync("LOCK TABLE scada_managed_schedules IN SHARE MODE", token);
        DateTimeOffset now = clock.GetUtcNow();
        List<(EquipmentScheduleRun Run, EquipmentSchedule Schedule)> due = [];
        List<(string Id, EquipmentSchedule Schedule, DateTimeOffset? EffectiveAt)> schedules = [];
        foreach (IConfigurationSection setting in settings)
        {
            if (!setting.GetValue<bool>("Enabled"))
            {
                continue;
            }

            EquipmentSchedule? schedule = ReadSchedule(setting);
            if (schedule is null)
            {
                LogInvalidSetting(logger, setting.Key);
                continue;
            }

            schedules.Add((setting.Key, schedule, null));
        }
        List<ManagedSchedule> published = await database.Set<ManagedSchedule>().AsNoTracking()
            .Where(item => item.Enabled && item.Published != null).ToListAsync(token);
        foreach (ManagedSchedule row in published)
        {
            ScheduleService.Definition definition = ScheduleService.Read(row.Published)!;
            ScheduleService.Resolved[]? targets = await ScheduleService.ResolveAsync(database, configuration, definition, token);
            if (targets is null)
            {
                LogUnavailableTarget(logger, row.Id);
                continue;
            }
            schedules.AddRange(targets.Select(item => ($"managed:{row.Id:N}:{item.Schedule.PointId:N}", item.Schedule, row.EffectiveAt)));
        }

        foreach ((string id, EquipmentSchedule schedule, DateTimeOffset? effectiveAt) in schedules)
        {
            DateTimeOffset? previous = await database.Set<EquipmentScheduleRun>()
                .Where(run => run.ScheduleId == id)
                .MaxAsync(run => (DateTimeOffset?)run.ScheduledAt, token);
            DateTimeOffset? occurrence = schedule.GetNext(previous);
            if (effectiveAt is DateTimeOffset start && occurrence is DateTimeOffset next && next < start)
            {
                long period = TimeSpan.FromDays(7).Ticks;
                long elapsed = (start - next).Ticks;
                long periods = (elapsed + period - 1) / period;
                occurrence = schedule.Weekly ? next.AddTicks(periods * period) : null;
            }
            // Catch up the audit in bounded batches. Missed commands are never submitted.
            for (int count = 0; count < 64 && occurrence is DateTimeOffset at && at <= now; count++)
            {
                string outcome = EquipmentSchedule.IsMissed(at, startedAt) ? "missed"
                    : schedule.ShouldSkipHoliday(at) ? "holiday" : "submitted";
                EquipmentScheduleRun run = new(id, at.ToUniversalTime()) { Outcome = outcome };
                database.Add(run);
                if (outcome == "submitted")
                {
                    due.Add((run, schedule));
                }

                occurrence = schedule.GetNext(at);
            }
        }

        // Claim each occurrence before sending so a process restart cannot replay it.
        await database.SaveChangesAsync(token);
        await claim.CommitAsync(token);
        await Task.WhenAll(due.Select(item => SubmitAsync(item.Run, item.Schedule, token)));
        await database.SaveChangesAsync(token);
    }

    private async Task SubmitAsync(EquipmentScheduleRun run, EquipmentSchedule schedule, CancellationToken token)
    {
        try
        {
            EquipmentControlAudit result = await control.ExecuteAsync(new EquipmentControlRequest(
                schedule.PointId, schedule.Value, run.ScheduleId, EquipmentCommandSource.Schedule, schedule.Kind), token);
            run.CommandId = result.Id;
        }
        catch (Exception error) when (!token.IsCancellationRequested)
        {
            run.Outcome = "failed";
            LogRunFailed(logger, error, run.ScheduleId);
        }
    }

    private static EquipmentSchedule? ReadSchedule(IConfiguration section)
    {
        if (!Guid.TryParse(section["PointId"], out Guid pointId) || pointId == Guid.Empty
            || section.GetValue<double?>("Value") is not double value || !double.IsFinite(value)
            || !DateTimeOffset.TryParseExact(section["FirstAt"], "yyyy-MM-dd'T'HH:mm:sszzz",
                System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out DateTimeOffset first))
        {
            return null;
        }

        return new EquipmentSchedule(pointId, value, first, section.GetValue<bool>("Weekly"),
            section.GetSection("Holidays").Get<DateOnly[]>() ?? []);
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Equipment schedule processing failed.")]
    private static partial void LogProcessingFailed(ILogger logger, Exception error);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Equipment schedule {ScheduleId} is missing a valid point, value or start time.")]
    private static partial void LogInvalidSetting(ILogger logger, string scheduleId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Managed schedule {ScheduleId} contains an unavailable target.")]
    private static partial void LogUnavailableTarget(ILogger logger, Guid scheduleId);

    [LoggerMessage(Level = LogLevel.Error, Message = "Equipment schedule {ScheduleId} could not be completed.")]
    private static partial void LogRunFailed(ILogger logger, Exception error, string scheduleId);
}
