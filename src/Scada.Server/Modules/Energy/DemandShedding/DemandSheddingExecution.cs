using Scada.Server.Modules.Alarms;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl;

namespace Scada.Server.Modules.Energy.DemandShedding;

/// <summary>
/// 對設備執行一個階段的卸載或復歸。先保存狀態與待送命令再送出，重新啟動後不重送；寫入失敗只記錄。
/// </summary>
internal sealed class DemandSheddingExecution(ScadaDbContext database, IEquipmentControl control, ILoadSwitches switches,
    IStageAlarms alarms, TimeProvider clock)
{
    private const string Actor = "需量卸載";

    public async Task<HashSet<int>> ShedStagesAsync(CancellationToken token) =>
        [.. await database.Set<DemandSheddingActiveStage>().Select(item => item.Stage).ToListAsync(token)];

    /// <summary>讓階段警報與保存的狀態一致（啟動時補上中斷前沒做完的部分）。</summary>
    public async Task ReconcileAlarmsAsync(DemandSettingsView settings, CancellationToken token)
    {
        HashSet<int> shed = await ShedStagesAsync(token);
        for (int stage = 1; stage <= settings.Stages.Length; stage++)
        {
            if (shed.Contains(stage))
            {
                await RaiseAsync(settings, stage, token);
            }
            else
            {
                await alarms.RecoverAsync(stage, token);
            }
        }
    }

    public async Task ShedAsync(DemandSettingsView settings, int stage, double demand, DateTimeOffset at,
        CancellationToken token)
    {
        IReadOnlyList<LoadSwitch> loads = await switches.ReadAsync(settings.Stages[stage - 1].Loads(), token);
        DemandSheddingEvent occurrence = NewEvent(stage, DemandSheddingRules.Shed, demand, at);
        List<DemandSheddingCommand> commands = [.. loads.Select((load, position) =>
        {
            (string result, string? reason) = load switch
            {
                { PointId: null } => (DemandSheddingCommand.Failed, "找不到唯一的啟停點，未下命令"),
                { IsOn: false } => (DemandSheddingCommand.Skipped, "卸載前本來就停止"),
                _ => (DemandSheddingCommand.Pending, null)
            };
            return new DemandSheddingCommand
            {
                EventId = occurrence.Id,
                EquipmentId = load.EquipmentId,
                EquipmentName = load.Name,
                Position = position,
                PointId = load.PointId,
                RunningBefore = load.IsOn,
                Result = result,
                Reason = reason
            };
        })];
        database.Add(occurrence);
        database.AddRange(commands);
        database.Add(new DemandSheddingActiveStage { Stage = stage, EventId = occurrence.Id });
        await database.SaveChangesAsync(token);
        await RaiseAsync(settings, stage, token);
        await SendAsync(commands, 0, stage, token);
    }

    /// <summary>只恢復由本功能停止、之後沒有被改動過的設備。</summary>
    public async Task RestoreAsync(int stage, double demand, DateTimeOffset at, CancellationToken token)
    {
        DemandSheddingActiveStage active = await database.Set<DemandSheddingActiveStage>()
            .SingleAsync(item => item.Stage == stage, token);
        DemandSheddingEvent shed = await database.Set<DemandSheddingEvent>().AsNoTracking()
            .SingleAsync(item => item.Id == active.EventId, token);
        List<DemandSheddingCommand> stops = await database.Set<DemandSheddingCommand>().AsNoTracking()
            .Where(item => item.EventId == shed.Id).OrderBy(item => item.Position).ToListAsync(token);
        Dictionary<Guid, LoadSwitch> current = (await switches.ReadAsync([.. stops.Select(item => new LoadChoice(item.EquipmentId, item.PointId))], token))
            .ToDictionary(item => item.EquipmentId);
        DemandSheddingEvent occurrence = NewEvent(stage, DemandSheddingRules.Restore, demand, at);
        List<DemandSheddingCommand> commands = [];
        foreach (DemandSheddingCommand stop in stops)
        {
            string? kept = await KeptReasonAsync(shed, stop, current.GetValueOrDefault(stop.EquipmentId), token);
            commands.Add(new DemandSheddingCommand
            {
                EventId = occurrence.Id,
                EquipmentId = stop.EquipmentId,
                EquipmentName = stop.EquipmentName,
                Position = stop.Position,
                PointId = stop.PointId,
                Result = kept is null ? DemandSheddingCommand.Pending : DemandSheddingCommand.Skipped,
                Reason = kept
            });
        }

        database.Add(occurrence);
        database.AddRange(commands);
        database.Remove(active);
        await database.SaveChangesAsync(token);
        await alarms.RecoverAsync(stage, token);
        await SendAsync(commands, 1, stage, token);
    }

    /// <summary>停用時結束所有已卸載的階段：不下命令，設備維持現狀，之後不再接續。</summary>
    public async Task EndAsync(CancellationToken token)
    {
        List<DemandSheddingActiveStage> ended = await database.Set<DemandSheddingActiveStage>()
            .OrderByDescending(item => item.Stage).ToListAsync(token);
        if (ended.Count == 0)
        {
            return;
        }

        Guid[] events = [.. ended.Select(item => item.EventId)];
        ILookup<Guid, DemandSheddingCommand> stops = (await database.Set<DemandSheddingCommand>().AsNoTracking()
            .Where(item => events.Contains(item.EventId)).ToListAsync(token)).ToLookup(item => item.EventId);
        foreach (DemandSheddingActiveStage active in ended)
        {
            DemandSheddingEvent occurrence = NewEvent(active.Stage, DemandSheddingRules.End, null, clock.GetUtcNow());
            database.Add(occurrence);
            database.AddRange(stops[active.EventId].Select(stop => new DemandSheddingCommand
            {
                EventId = occurrence.Id,
                EquipmentId = stop.EquipmentId,
                EquipmentName = stop.EquipmentName,
                Position = stop.Position,
                PointId = stop.PointId,
                Result = DemandSheddingCommand.Skipped,
                Reason = "需量卸載已停用，維持現狀"
            }));
            database.Remove(active);
        }

        await database.SaveChangesAsync(token);
        foreach (DemandSheddingActiveStage active in ended)
        {
            await alarms.RecoverAsync(active.Stage, token);
        }
    }

    /// <summary>不復歸的原因；null 代表要恢復運轉。</summary>
    private async Task<string?> KeptReasonAsync(DemandSheddingEvent shed, DemandSheddingCommand stop, LoadSwitch? current,
        CancellationToken token)
    {
        if (stop.Result == DemandSheddingCommand.Skipped)
        {
            return "卸載時本來就停止，不復歸";
        }

        if (stop.PointId is not Guid point || current is null)
        {
            return "卸載時未下命令或設備已移除";
        }

        if (stop.RunningBefore is null)
        {
            return "卸載前狀態讀不到，不自動復歸";
        }

        LoadStopHistory history = await switches.SinceAsync(point, shed.OccurredAt, token);
        if (!history.Stopped)
        {
            return "卸載命令沒有成功，不復歸";
        }

        if (history.ChangedBy is not null)
        {
            return $"停止之後已由「{history.ChangedBy}」改動，維持現狀";
        }

        return current.PointId == point && current.IsOn == true ? "設備已在運轉" : null;
    }

    /// <summary>at 為判斷當下的時間，事件間隔才會與設定的延遲一致。</summary>
    private static DemandSheddingEvent NewEvent(int stage, string direction, double? demand, DateTimeOffset at)
    {
        DateTime now = at.UtcDateTime;
        return new DemandSheddingEvent
        {
            Id = Guid.NewGuid(),
            Stage = stage,
            Direction = direction,
            // 資料庫精度到微秒；之後以此時間比對控制紀錄
            OccurredAt = now.AddTicks(-(now.Ticks % TimeSpan.TicksPerMicrosecond)),
            DemandKw = demand
        };
    }

    private Task RaiseAsync(DemandSettingsView settings, int stage, CancellationToken token) =>
        alarms.RaiseAsync(stage, settings.Stages[stage - 1].AlarmLevel!, settings.Stages[stage - 1].AlarmText!, token);

    private async Task SendAsync(List<DemandSheddingCommand> commands, double value, int stage, CancellationToken token)
    {
        await Task.WhenAll(commands.Where(item => item.Result == DemandSheddingCommand.Pending).Select(async command =>
        {
            EquipmentControlAudit audit = await control.ExecuteAsync(new EquipmentControlRequest(command.PointId!.Value, value,
                Actor, EquipmentCommandSource.LoadShedding, SourceName: $"{Actor}第 {stage} 階段"), token);
            bool written = audit.Outcome == "written";
            command.Result = written ? DemandSheddingCommand.Written : DemandSheddingCommand.Failed;
            command.Feedback = audit.Feedback;
            command.Reason = written ? null : $"設備沒有接受命令（{audit.Reason ?? audit.Outcome}）";
        }));
        await database.SaveChangesAsync(token);
    }
}
