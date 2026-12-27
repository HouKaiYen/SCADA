using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Database.Changes;

using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.Licensing;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed partial class EquipmentScheduleWorker(IServiceScopeFactory scopes, IConfiguration configuration,
    IEquipmentControl control, IScheduledActivation automation, TimeProvider clock, IRunPermit permit,
    ILogger<EquipmentScheduleWorker> logger) : BackgroundService
{
    private readonly DataWatch watch = new(clock);

    /// <summary>全部排程中最早的下一次時間。</summary>
    private DateTimeOffset nextDue;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        DateTimeOffset startedAt = clock.GetUtcNow();
        if (configuration.GetSection("EquipmentControl:Schedules").GetChildren().Any())
        {
            LogConfiguredSchedules(logger);
        }

        using PeriodicTimer timer = new(TimeSpan.FromSeconds(1), clock);
        do
        {
            if (!permit.Allowed)
            {
                // 停止期間錯過的排程只留紀錄，恢復後不補執行
                startedAt = clock.GetUtcNow();
                watch.Reset();
                continue;
            }

            try
            {
                await PollAsync(startedAt, stoppingToken);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                watch.Reset();
                LogProcessingFailed(logger, error);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    /// <summary>設定沒有變更且還沒到任何排程的時間時不處理。</summary>
    internal async Task PollAsync(DateTimeOffset startedAt, CancellationToken token)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        DataChanges changes = await watch.CheckAsync(database, token);
        if (!changes.Settings && clock.GetUtcNow() < nextDue)
        {
            return;
        }

        await using Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction claim = await database.Database.BeginTransactionAsync(token);
        // A schedule edit or disable can take effect before or after a claim, never during it.
        await database.Database.ExecuteSqlRawAsync("LOCK TABLE scada_managed_schedules IN SHARE MODE", token);
        DateTimeOffset now = clock.GetUtcNow();
        List<(EquipmentScheduleRun Run, Planned Plan, double Value)> due = [];
        List<Planned> schedules = [];
        List<ManagedSchedule> published = await database.Set<ManagedSchedule>().AsNoTracking()
            .Where(item => item.Enabled && item.Published != null).ToListAsync(token);
        ScheduleService.Definition[] definitions =
            [.. published.Select(row => ScheduleDefinitions.Read(row.Published, configuration)!)];
        EquipmentSchedule[][] resolved = await ScheduleDefinitions.ResolveAsync(database, configuration, definitions, token);
        foreach ((ManagedSchedule row, ScheduleService.Definition definition, EquipmentSchedule[] targets)
            in published.Zip(definitions, resolved))
        {
            // 沒有啟用時間時只從服務啟動起算
            string name = ScheduleDefinitions.DisplayName(row.Id, definition);
            schedules.AddRange(targets.Select(item => new Planned(item, row.EffectiveAt ?? startedAt, name, row.Id,
                ActorOf(row.Id, item, targets))));
        }

        Dictionary<RunTarget, DateTimeOffset?> previousRuns = await PreviousRunsAsync(database, schedules, token);
        DateTimeOffset next = DateTimeOffset.MaxValue;
        foreach (Planned plan in schedules)
        {
            (EquipmentSchedule schedule, DateTimeOffset effectiveAt, _, Guid scheduleId, _) = plan;
            Guid pointId = schedule.PointId;
            string kind = ScheduleDefinitionRules.KindOf(schedule.Kind);
            DateTimeOffset? previous = previousRuns[new(scheduleId, pointId, kind)];
            ScheduledOccurrence? occurrence = schedule.GetNext(previous, effectiveAt);
            // Catch up the audit in bounded batches. Missed commands are never submitted.
            for (int count = 0; count < 64 && occurrence is not null && occurrence.At <= now; count++)
            {
                string outcome = EquipmentSchedule.IsMissed(occurrence.At, startedAt) ? "missed"
                    : occurrence.Holiday ? "holiday" : !occurrence.Valid ? "invalidTarget" : "submitted";
                EquipmentScheduleRun run = new(scheduleId, pointId, kind, occurrence.At.ToUniversalTime())
                {
                    Outcome = outcome
                };
                database.Add(run);
                if (outcome == "submitted")
                {
                    due.Add((run, plan, occurrence.Value));
                }
                else
                {
                    // 停機錯過的時間點只留紀錄，不補送命令
                    database.Add(Skipped(run, plan, occurrence.Value, outcome));
                }

                occurrence = schedule.GetNext(run.ScheduledAt, effectiveAt);
            }

            if (occurrence is not null && occurrence.At < next)
            {
                next = occurrence.At;
            }
        }

        // Claim each occurrence before sending so a process restart cannot replay it.
        await database.SaveChangesAsync(token);
        await claim.CommitAsync(token);
        nextDue = next;
        await Task.WhenAll(due.Select(item => SubmitAsync(item.Run, item.Plan, item.Value, token)));
        // 送出期間排程可能已被刪除、紀錄隨之移除：以更新寫回結果，找不到的紀錄直接略過
        foreach ((EquipmentScheduleRun run, _, _) in due)
        {
            await database.Set<EquipmentScheduleRun>()
                .Where(item => item.ScheduleId == run.ScheduleId && item.PointId == run.PointId && item.Kind == run.Kind
                    && item.ScheduledAt == run.ScheduledAt)
                .ExecuteUpdateAsync(setters => setters.SetProperty(item => item.Outcome, run.Outcome)
                    .SetProperty(item => item.CommandId, run.CommandId), token);
        }
    }

    /// <summary>控制紀錄的操作者代碼；同一點位同時是控制與警報開關對象時，警報開關另用後綴區分。</summary>
    private static string ActorOf(Guid scheduleId, EquipmentSchedule target, EquipmentSchedule[] targets) =>
        $"managed:{scheduleId:N}:{target.PointId:N}" + (target.Kind == EquipmentControlKind.Arming
            && targets.Any(other => other.PointId == target.PointId && other.Kind != target.Kind) ? ":arming" : "");

    /// <summary>一個對象的排程：時間表、啟用時間，以及寫入控制紀錄的排程名稱、識別碼與操作者代碼。</summary>
    /// <summary>各對象上次排定執行的時間；一次查完，每個對象只由索引取最後一筆，不隨歷史紀錄變慢。</summary>
    private static async Task<Dictionary<RunTarget, DateTimeOffset?>> PreviousRunsAsync(ScadaDbContext database,
        List<Planned> schedules, CancellationToken token)
    {
        RunTarget[] targets = [.. schedules.Select(plan => new RunTarget(plan.ScheduleId, plan.Schedule.PointId,
            ScheduleDefinitionRules.KindOf(plan.Schedule.Kind))).Distinct()];
        Guid[] scheduleIds = [.. targets.Select(target => target.ScheduleId)];
        Guid[] pointIds = [.. targets.Select(target => target.PointId)];
        string[] kinds = [.. targets.Select(target => target.Kind)];
        List<PreviousRun> runs = await database.Database.SqlQuery<PreviousRun>($"""
            SELECT chosen.schedule_id AS "ScheduleId", chosen.point_id AS "PointId", chosen.kind AS "Kind",
                (SELECT max(run."ScheduledAt") FROM scada_equipment_schedule_runs AS run
                    WHERE run."ScheduleId" = chosen.schedule_id AND run."PointId" = chosen.point_id
                        AND run."Kind" = chosen.kind) AS "At"
            FROM unnest({scheduleIds}, {pointIds}, {kinds}) AS chosen(schedule_id, point_id, kind)
            """).ToListAsync(token);
        return runs.ToDictionary(run => new RunTarget(run.ScheduleId, run.PointId, run.Kind), run => run.At);
    }

    private readonly record struct RunTarget(Guid ScheduleId, Guid PointId, string Kind);

    private sealed record PreviousRun(Guid ScheduleId, Guid PointId, string Kind, DateTimeOffset? At);

    private sealed record Planned(EquipmentSchedule Schedule, DateTimeOffset EffectiveAt, string Name, Guid ScheduleId,
        string Actor);

    /// <summary>未送出命令的排程時間點：以結果 skipped 與原因記入控制稽核。</summary>
    private static EquipmentControlAudit Skipped(EquipmentScheduleRun run, Planned plan, double value, string reason) =>
        new(Guid.NewGuid(), plan.Schedule.PointId, plan.Actor, nameof(EquipmentCommandSource.Schedule),
            double.IsFinite(value) ? value : 0, run.ScheduledAt)
        {
            TargetKind = run.Kind,
            SourceName = plan.Name,
            ScheduleId = plan.ScheduleId,
            Outcome = "skipped",
            Reason = reason
        };

    private async Task SubmitAsync(EquipmentScheduleRun run, Planned plan, double value, CancellationToken token)
    {
        try
        {
            if (plan.Schedule.Kind is EquipmentControlKind.Button or EquipmentControlKind.Group)
            {
                await ActivateAsync(run, plan, value, token);
                return;
            }

            EquipmentControlAudit result = await control.ExecuteAsync(new EquipmentControlRequest(
                plan.Schedule.PointId, value, plan.Actor, EquipmentCommandSource.Schedule, plan.Schedule.Kind,
                plan.Name, plan.ScheduleId), token);
            run.CommandId = result.Id;
        }
        catch (Exception error) when (!token.IsCancellationRequested)
        {
            run.Outcome = "failed";
            LogRunFailed(logger, error, plan.ScheduleId);
        }
    }

    /// <summary>按下按鍵或套用群組：由連動決定要送出的控制，紀錄來源為排程。</summary>
    private async Task ActivateAsync(EquipmentScheduleRun run, Planned plan, double value, CancellationToken token)
    {
        ActivationOrigin origin = new(EquipmentCommandSource.Schedule, plan.Actor, plan.Name, ScheduleId: plan.ScheduleId);
        ActivationPlan activation = plan.Schedule.Kind == EquipmentControlKind.Button
            ? await automation.PressAsync(plan.Schedule.PointId, value, origin, token)
            : await automation.ApplyGroupAsync(plan.Schedule.PointId, origin, token);
        run.CommandId = activation.RecordId;
        run.Outcome = activation.Outcome == "executed" ? "submitted" : activation.Outcome;
        await Task.WhenAll(activation.Commands.Select(command => control.ExecuteAsync(command, token)));
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Equipment schedule processing failed.")]
    private static partial void LogProcessingFailed(ILogger logger, Exception error);

    [LoggerMessage(Level = LogLevel.Warning, Message = "設定檔的 EquipmentControl:Schedules 已停用，不會執行；請改在排程頁建立排程。")]
    private static partial void LogConfiguredSchedules(ILogger logger);

    [LoggerMessage(Level = LogLevel.Error, Message = "Equipment schedule {ScheduleId} could not be completed.")]
    private static partial void LogRunFailed(ILogger logger, Exception error, Guid scheduleId);
}
