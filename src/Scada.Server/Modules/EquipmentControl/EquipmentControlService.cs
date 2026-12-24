using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl;

internal sealed partial class EquipmentControlService(IServiceScopeFactory scopes, IConfiguration configuration,
    SimulatedPointDriver driver, ModbusDriver modbus, TimeProvider clock, ILogger<EquipmentControlService> logger)
    : BackgroundService, IEquipmentControl
{
    private readonly Channel<Submission> queue = Channel.CreateBounded<Submission>(
        new BoundedChannelOptions(256) { SingleReader = true });

    public async Task<EquipmentControlAudit> ExecuteAsync(EquipmentControlRequest request, CancellationToken cancellationToken)
    {
        Submission submission = new(request, clock.GetUtcNow());
        await queue.Writer.WriteAsync(submission, cancellationToken);
        return await submission.Result.Task.WaitAsync(cancellationToken);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            while (await queue.Reader.WaitToReadAsync(stoppingToken))
            {
                // Collect simultaneously pending submissions before dispatching any of them.
                await Task.Delay(TimeSpan.FromMilliseconds(50), clock, stoppingToken);
                List<Submission> batch = [];
                int ready = queue.Reader.Count;
                while (batch.Count < ready && queue.Reader.TryRead(out Submission? submission))
                {
                    batch.Add(submission);
                }

                try
                {
                    await DispatchAsync(batch, stoppingToken);
                }
                catch (Exception error) when (!stoppingToken.IsCancellationRequested)
                {
                    LogDispatchFailed(logger, error);
                    foreach (Submission submission in batch)
                    {
                        submission.Result.TrySetException(error);
                    }
                }
                finally
                {
                    if (stoppingToken.IsCancellationRequested)
                    {
                        foreach (Submission submission in batch)
                        {
                            submission.Result.TrySetCanceled(stoppingToken);
                        }
                    }
                }
            }
        }
        finally
        {
            queue.Writer.TryComplete();
            while (queue.Reader.TryRead(out Submission? submission))
            {
                submission.Result.TrySetCanceled(stoppingToken);
            }
        }
    }

    private async Task DispatchAsync(List<Submission> batch, CancellationToken token)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        RoleAccess access = scope.ServiceProvider.GetRequiredService<RoleAccess>();
        Guid[] points = batch.Select(item => item.Request.PointId).Distinct().ToArray();
        Dictionary<Guid, Target> targets = await (
            from binding in database.Set<PointBinding>().AsNoTracking()
            join point in database.Set<Point>().AsNoTracking() on binding.PointId equals point.Id
            join device in database.Set<Device>().AsNoTracking() on point.DeviceId equals device.Id
            where points.Contains(point.Id) && point.Enabled && !point.IsCalculated && device.Protocol == "simulation"
            select new Target(point.Id, device.Id, binding.Address)).ToDictionaryAsync(item => item.PointId, token);

        Dictionary<Guid, ModbusTarget> modbusTargets = await ModbusTargetsAsync(database,
            [.. points.Where(id => !targets.ContainsKey(id))], token);
        List<Prepared> prepared = [];
        List<PointArmingControl.Prepared> armings = [];
        List<EquipmentControlAudit> audits = [];
        for (int index = 0; index < batch.Count; index++)
        {
            Submission submission = batch[index];
            EquipmentControlRequest request = submission.Request;
            EquipmentControlAudit audit = new(Guid.NewGuid(), request.PointId, request.Actor, request.Source.ToString(),
                request.Value, submission.AcceptedAt)
            {
                TargetKind = request.Kind == EquipmentControlKind.Arming ? "arming" : "control",
                SourceName = request.Source == EquipmentCommandSource.Manual ? request.Actor : request.SourceName,
                ScheduleId = request.ScheduleId
            };
            audits.Add(audit);
            database.Add(audit);
            if (request.Kind == EquipmentControlKind.Arming)
            {
                // 警報開關只更新 SCADA 保存的狀態，不進入通訊設備的寫入流程
                if (await PointArmingControl.PrepareAsync(database, access, audit, index, request, token) is { } arming)
                {
                    armings.Add(arming);
                }
                else
                {
                    Reject(audit);
                }

                continue;
            }

            if (modbusTargets.TryGetValue(request.PointId, out ModbusTarget? equipmentTarget))
            {
                Prepared? planned = await PrepareModbusAsync(database, access, equipmentTarget, audit, index, request, token);
                if (planned is null)
                {
                    Reject(audit);
                }
                else
                {
                    prepared.Add(planned);
                }

                continue;
            }

            IConfigurationSection settings = configuration.GetSection($"EquipmentControl:Points:{request.PointId}");
            if (!double.IsFinite(request.Value) || !Enum.IsDefined(request.Source)
                || !targets.TryGetValue(request.PointId, out Target? target) || !settings.GetValue<bool>("Writable"))
            {
                Reject(audit);
                continue;
            }

            if (request.Source == EquipmentCommandSource.Manual
                && !await CanWriteManuallyAsync(access, request.Actor, target, request.Value, token))
            {
                Reject(audit, ControlReasons.Forbidden);
                continue;
            }

            Guid feedbackId = settings.GetValue<Guid?>("FeedbackPointId") ?? request.PointId;
            string? feedbackAddress = await FeedbackAddressAsync(database, target.DeviceId, feedbackId, token);
            if (feedbackAddress is null)
            {
                Reject(audit);
                continue;
            }

            TimeSpan timeout = TimeSpan.FromMilliseconds(Math.Clamp(settings.GetValue("FeedbackTimeoutMs", 1000), 50, 10000));
            prepared.Add(new Prepared(new PendingEquipmentCommand(audit.Id, request.PointId, request.Value, request.Source, index),
                audit, target, feedbackAddress, timeout));
        }

        // Commit every accepted or rejected request before any simulated write can occur.
        await database.SaveChangesAsync(token);
        await PointArmingControl.ApplyAsync(database, armings, GetPriority, clock.GetUtcNow(), token);
        Dictionary<Guid, Prepared> byId = prepared.ToDictionary(item => item.Pending.CommandId);
        foreach (IGrouping<Guid, Prepared> device in prepared.GroupBy(item => item.Target.DeviceId))
        {
            EquipmentCommandDecision decision = GetPriority(device.Key).ResolveConflict(device.Select(item => item.Pending).ToArray());
            foreach (PendingEquipmentCommand displaced in decision.Superseded)
            {
                Supersede(byId[displaced.CommandId].Audit,
                    byId[decision.Eligible.First(winner => winner.PointId == displaced.PointId).CommandId].Audit);
            }
            foreach (PendingEquipmentCommand eligible in decision.Eligible)
            {
                Prepared item = byId[eligible.CommandId];
                if (eligible.Source == EquipmentCommandSource.Manual
                    && !await AllowedManuallyAsync(access, item, eligible.Value, token))
                {
                    Reject(item.Audit, ControlReasons.Forbidden);
                    continue;
                }
                await WriteAsync(database, item, token);
            }
        }

        await MarkOverriddenAsync(database, audits, token);
        await database.SaveChangesAsync(token);
        for (int index = 0; index < batch.Count; index++)
        {
            batch[index].Result.TrySetResult(audits[index]);
        }
    }

    private static void Reject(EquipmentControlAudit audit, string reason = ControlReasons.InvalidTarget)
    {
        audit.Outcome = "rejected";
        audit.Reason ??= reason;
    }

    internal static void Supersede(EquipmentControlAudit displaced, EquipmentControlAudit winner)
    {
        displaced.Outcome = "superseded";
        displaced.Reason = ControlReasons.Superseded;
        displaced.OverriddenById = winner.Id;
    }

    /// <summary>已寫入的命令覆蓋同一對象上一筆值不同的已寫入命令；同一批內的勝出命令值相同，不互相覆蓋。</summary>
    private static async Task MarkOverriddenAsync(ScadaDbContext database, List<EquipmentControlAudit> batch,
        CancellationToken token)
    {
        Guid[] current = [.. batch.Select(item => item.Id)];
        foreach (EquipmentControlAudit written in batch.Where(item => item.Outcome == "written")
            .DistinctBy(item => (item.PointId, item.TargetKind)))
        {
            EquipmentControlAudit? previous = await database.Set<EquipmentControlAudit>()
                .Where(item => item.PointId == written.PointId && item.TargetKind == written.TargetKind
                    && item.Outcome == "written" && !current.Contains(item.Id))
                .OrderByDescending(item => item.AcceptedAt).FirstOrDefaultAsync(token);
            if (previous is not null && previous.Value != written.Value)
            {
                previous.OverriddenById = written.Id;
            }
        }
    }

    private Task<bool> AllowedManuallyAsync(RoleAccess access, Prepared item, double value, CancellationToken token) =>
        item.Modbus is { } write
            ? access.CanOnEquipmentAsync(item.Audit.Actor, write.Target.EquipmentId, ActionFor(write.Target, value), token)
            : CanWriteManuallyAsync(access, item.Audit.Actor, item.Target, value, token);

    private Task<bool> CanWriteManuallyAsync(RoleAccess access, string actor, Target target, double value,
        CancellationToken token)
    {
        IConfigurationSection settings = configuration.GetSection($"EquipmentControl:Points:{target.PointId}");
        string[] matches = settings.GetSection("ManualActions").GetChildren()
            .Where(action => double.TryParse(action.Value, System.Globalization.NumberStyles.Float,
                System.Globalization.CultureInfo.InvariantCulture, out double configured) && configured == value)
            .Select(action => action.Key).Take(2).ToArray();
        return access.CanControlPointAsync(actor, target.PointId, matches is [string action] ? ActionFor(action) : null, token);
    }

    private EquipmentCommandPriority GetPriority(Guid deviceId)
    {
        EquipmentCommandSource[]? order = configuration.GetSection($"EquipmentControl:Devices:{deviceId}:Priority")
            .Get<EquipmentCommandSource[]>();
        return order switch
        {
            null => EquipmentCommandPriority.Default,
            { Length: 3 } => new EquipmentCommandPriority(order[0], order[1], order[2]),
            _ => throw new InvalidOperationException("Equipment control priority must include all three sources.")
        };
    }

    private static Task<string?> FeedbackAddressAsync(ScadaDbContext database, Guid deviceId, Guid pointId, CancellationToken token) =>
        (from binding in database.Set<PointBinding>().AsNoTracking()
         join point in database.Set<Point>().AsNoTracking() on binding.PointId equals point.Id
         where point.Id == pointId && point.DeviceId == deviceId && point.Enabled && !point.IsCalculated
         select binding.Address).SingleOrDefaultAsync(token);

    private async Task WriteAsync(ScadaDbContext database, Prepared item, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        if (item.Modbus is not null)
        {
            await WriteModbusAsync(database, item, token);
            return;
        }

        driver.SetReading(item.Target.Address, item.Pending.Value);
        item.Audit.ExecutedAt = clock.GetUtcNow();
        item.Audit.Outcome = "written";
        await database.SaveChangesAsync(token);
        long started = clock.GetTimestamp();
        do
        {
            item.Audit.ObservedValue = await driver.ReadAsync(item.FeedbackAddress, token);
            if (item.Audit.ObservedValue == item.Pending.Value)
            {
                item.Audit.Feedback = "confirmed";
                return;
            }

            await Task.Delay(TimeSpan.FromMilliseconds(25), clock, token);
        }
        while (clock.GetElapsedTime(started) < item.Timeout);

        item.Audit.Feedback = "timedOut";
        item.Audit.Reason = ControlReasons.TimedOut;
    }

    /// <summary>
    /// 設備點位的控制目標：點位的解碼規則反推要寫入的內容，寫到起始位址所在模組的連線與 Unit ID。
    /// 衝突、授權與稽核以設備為單位。
    /// </summary>
    private sealed record ModbusTarget(Guid PointId, Guid EquipmentId, PointDecodingRule Rule, bool Pulse, Guid FeedbackPointId,
        TimeSpan Timeout, ModbusConnection Connection, ModbusDevice Module, ModbusPoint Start, string OnText, string OffText,
        IReadOnlyDictionary<long, string> States);

    private sealed record ModbusWrite(ModbusTarget Target, ControlPlan Plan);

    private sealed record Target(Guid PointId, Guid DeviceId, string Address);
    private sealed record Prepared(PendingEquipmentCommand Pending, EquipmentControlAudit Audit, Target Target,
        string FeedbackAddress, TimeSpan Timeout, ModbusWrite? Modbus = null);

    /// <summary>
    /// 可控制的設備點位各自接受的動作（pulse 表示按鈕送出）：按鈕只能送出，其他對象的值須符合解碼規則。
    /// 與控制入口讀取相同的資料庫控制設定；不在結果中的點位不是可控制的設備點位。
    /// </summary>
    internal static async Task<Dictionary<Guid, Func<bool, double, bool>>> EquipmentActionsAsync(ScadaDbContext database,
        Guid[] ids, CancellationToken token) =>
        (await ModbusTargetsAsync(database, ids, token)).ToDictionary(item => item.Key,
            item => (Func<bool, double, bool>)((pulse, value) =>
                pulse == item.Value.Pulse && ControlEncoder.Accepts(item.Value.Rule, value)));

    /// <summary>可寫入的設備點位：解碼規則、起始位址所在的連線與模組，以及控制與實際值設定。</summary>
    private static async Task<Dictionary<Guid, ModbusTarget>> ModbusTargetsAsync(ScadaDbContext database, Guid[] ids,
        CancellationToken token)
    {
        if (ids.Length == 0)
        {
            return [];
        }

        List<EquipmentPoint> settings = await database.Set<EquipmentPoint>().AsNoTracking()
            .Where(item => ids.Contains(item.PointId) && item.Writable).ToListAsync(token);
        Guid[] writable = [.. settings.Select(item => item.PointId)];
        Dictionary<Guid, PointDecodingRule> rules = (await database.Set<PointDecodingConfiguration>().AsNoTracking()
                .Where(item => writable.Contains(item.PointId)).ToListAsync(token))
            .ToDictionary(item => item.PointId, item => item.ReadRule());
        Guid[] starts = [.. rules.Values.Select(rule => rule.Sources[0]).Distinct()];
        var locations = (await (
            from point in database.Set<Point>().AsNoTracking()
            join address in database.Set<ModbusPoint>().AsNoTracking() on point.Id equals address.PointId
            join module in database.Set<ModbusDevice>().AsNoTracking() on point.DeviceId equals module.DeviceId
            join connection in database.Set<ModbusConnection>().AsNoTracking() on module.ConnectionId equals connection.Id
            where starts.Contains(point.Id) && point.Enabled
            select new { point.Id, address, module, connection }).ToListAsync(token)).ToDictionary(item => item.Id);
        ILookup<Guid, PointState> states = (await database.Set<PointState>().AsNoTracking()
            .Where(item => writable.Contains(item.PointId)).ToListAsync(token)).ToLookup(item => item.PointId);
        Dictionary<Guid, ModbusTarget> result = [];
        foreach (EquipmentPoint setting in settings)
        {
            if (!rules.TryGetValue(setting.PointId, out PointDecodingRule? rule)
                || !locations.TryGetValue(rule.Sources[0], out var location))
            {
                continue;
            }

            result[setting.PointId] = new ModbusTarget(setting.PointId, setting.EquipmentId, rule, setting.Pulse,
                setting.FeedbackPointId ?? setting.PointId,
                TimeSpan.FromMilliseconds(Math.Clamp(setting.FeedbackTimeoutMs ?? 1000, 100, 60000)),
                location.connection, location.module, location.address, setting.OnText, setting.OffText,
                states[setting.PointId].ToDictionary(state => state.Code, state => state.Text));
        }

        return result;
    }

    /// <summary>授權用的控制動作：開關寫 1 為啟動、寫 0 為停止，其餘（數值、代碼對照）為調整設定值。</summary>
    private static string ActionFor(ModbusTarget target, double value) => target.Rule.Mode switch
    {
        PointDecodingMode.Direct or PointDecodingMode.RegisterBit when target.States.Count == 0 =>
            value == 1 ? RoleActions.ControlStart : RoleActions.ControlStop,
        _ => RoleActions.ControlSetpoint
    };

    /// <summary>模擬點位的手動動作鍵：start、stop 為啟動、停止，其餘為調整設定值。</summary>
    private static string ActionFor(string manualAction) => manualAction switch
    {
        "start" => RoleActions.ControlStart,
        "stop" => RoleActions.ControlStop,
        _ => RoleActions.ControlSetpoint
    };

    /// <summary>
    /// 檢查設備點位的控制並反推寫入內容；不可控制、值無法寫入（超出範圍、不在代碼對照內、按鈕只能送出開）
    /// 或沒有授權時為 null。
    /// </summary>
    private static async Task<Prepared?> PrepareModbusAsync(ScadaDbContext database, RoleAccess access, ModbusTarget target,
        EquipmentControlAudit audit, int index, EquipmentControlRequest request, CancellationToken token)
    {
        if (!double.IsFinite(request.Value) || !Enum.IsDefined(request.Source) || (target.Pulse && request.Value != 1))
        {
            return null;
        }

        Guid[] scaleIds = [.. target.Rule.SourceIds().Except(target.Rule.Sources)];
        Dictionary<Guid, double> scales = [];
        foreach (Guid id in scaleIds)
        {
            PointSample? latest = await database.Set<PointSample>().AsNoTracking().Where(sample => sample.PointId == id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefaultAsync(token);
            if (latest is { Quality: "good", Value: double value })
            {
                scales[id] = value;
            }
        }

        if (ControlEncoder.Encode(target.Rule, request.Value, scales) is not ControlPlan plan
            || !IsWritableArea(plan, target.Start.Area))
        {
            return null;
        }

        if (request.Source == EquipmentCommandSource.Manual
            && !await access.CanOnEquipmentAsync(request.Actor, target.EquipmentId, ActionFor(target, request.Value), token))
        {
            audit.Reason = ControlReasons.Forbidden;
            return null;
        }

        return new Prepared(new PendingEquipmentCommand(audit.Id, request.PointId, request.Value, request.Source, index),
            audit, new Target(request.PointId, target.EquipmentId, ""), "", target.Timeout,
            new ModbusWrite(target, plan));
    }

    private static bool IsWritableArea(ControlPlan plan, string area) => plan.Kind == ControlWriteKind.Coil
        ? area == "coil" : area == "holdingRegister";

    /// <summary>寫入 Modbus 後，以實際值點位（預設為點位本身）的解碼讀值確認；逾時未達成為 timedOut。</summary>
    private async Task WriteModbusAsync(ScadaDbContext database, Prepared item, CancellationToken token)
    {
        ModbusWrite write = item.Modbus!;
        ModbusTarget target = write.Target;
        try
        {
            switch (write.Plan.Kind)
            {
                case ControlWriteKind.Coil:
                    await modbus.WriteAsync(target.Connection, target.Module, target.Start, write.Plan.Words[0], token);
                    break;
                case ControlWriteKind.Registers:
                    await modbus.WriteRegistersAsync(target.Connection, target.Module, target.Start.Address, write.Plan.Words, token);
                    break;
                default:
                    await modbus.WriteMaskedRegisterAsync(target.Connection, target.Module, target.Start.Address,
                        write.Plan.Mask, write.Plan.Words[0], token);
                    break;
            }
        }
        catch (Exception error) when (error is IOException or TimeoutException or System.Net.Sockets.SocketException
            or NModbus.SlaveException)
        {
            item.Audit.Outcome = "failed";
            item.Audit.Reason = ControlReasons.WriteFailed;
            return;
        }

        item.Audit.ExecutedAt = clock.GetUtcNow();
        item.Audit.Outcome = "written";
        await database.SaveChangesAsync(token);
        double requested = item.Pending.Value;
        long started = clock.GetTimestamp();
        do
        {
            PointSample? sample = await database.Set<PointSample>().AsNoTracking()
                .Where(row => row.PointId == target.FeedbackPointId).OrderByDescending(row => row.SampledAt)
                .FirstOrDefaultAsync(token);
            if (sample is { Quality: "good", Value: double observed })
            {
                item.Audit.ObservedValue = observed;
                if (Math.Abs(observed - requested) <= Math.Max(1e-6, Math.Abs(requested) * 1e-6))
                {
                    item.Audit.Feedback = "confirmed";
                    return;
                }
            }

            await Task.Delay(TimeSpan.FromMilliseconds(100), clock, token);
        }
        while (clock.GetElapsedTime(started) < item.Timeout);

        item.Audit.Feedback = "timedOut";
        item.Audit.Reason = ControlReasons.TimedOut;
    }

    private sealed record Submission(EquipmentControlRequest Request, DateTimeOffset AcceptedAt)
    {
        public TaskCompletionSource<EquipmentControlAudit> Result { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Equipment command dispatch failed.")]
    private static partial void LogDispatchFailed(ILogger logger, Exception error);
}
