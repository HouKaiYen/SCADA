using Scada.Server.Modules.Acquisition.Sampling;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl;

internal sealed partial class EquipmentControlService(IServiceScopeFactory scopes, IConfiguration configuration,
    SimulatedPointDriver driver, ModbusDriver modbus, BacnetDriver bacnet, TimeProvider clock, IRunPermit permit,
    ILogger<EquipmentControlService> logger)
    : BackgroundService, IEquipmentControl
{
    private readonly Channel<Submission> queue = Channel.CreateBounded<Submission>(
        new BoundedChannelOptions(256) { SingleReader = true });
    private readonly SemaphoreSlim accepting = new(1, 1);
    private DateTimeOffset lastAccepted;

    public async Task<EquipmentControlAudit> ExecuteAsync(EquipmentControlRequest request, CancellationToken cancellationToken)
    {
        Submission submission = await AcceptAsync(request, cancellationToken);
        return await submission.Result.Task.WaitAsync(cancellationToken);
    }

    /// <summary>
    /// 受理時間與排入佇列一併完成，執行順序即受理順序；時間至少相差 1 微秒（資料庫精度），紀錄排序才固定。
    /// </summary>
    private async Task<Submission> AcceptAsync(EquipmentControlRequest request, CancellationToken token)
    {
        await accepting.WaitAsync(token);
        try
        {
            DateTimeOffset now = clock.GetUtcNow(), next = lastAccepted.AddMicroseconds(1);
            lastAccepted = now > next ? now : next;
            Submission submission = new(request, lastAccepted);
            await queue.Writer.WriteAsync(submission, token);
            return submission;
        }
        finally
        {
            accepting.Release();
        }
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

        Guid[] physical = [.. points.Where(id => !targets.ContainsKey(id))];
        Dictionary<Guid, ModbusTarget> modbusTargets = await ModbusTargetsAsync(database, physical, token);
        Dictionary<Guid, BacnetTarget> bacnetTargets = await BacnetTargetsAsync(database, physical, token);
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
                TargetKind = request.Kind switch
                {
                    EquipmentControlKind.Arming => "arming",
                    EquipmentControlKind.Release => ReleaseKind,
                    _ => "control"
                },
                SourceName = request.Source == EquipmentCommandSource.Manual ? request.Actor : request.SourceName,
                ScheduleId = request.ScheduleId,
                Detail = request.Detail
            };
            audits.Add(audit);
            database.Add(audit);
            if (request.Kind == EquipmentControlKind.Arming)
            {
                // 警報開關只更新 SCADA 保存的狀態，不進入通訊設備的寫入流程
                if (await PointArmingControl.PrepareAsync(database, access, audit, request, token) is { } arming)
                {
                    armings.Add(arming);
                }
                else
                {
                    Reject(audit);
                }

                continue;
            }

            DeviceTarget? equipmentTarget = modbusTargets.GetValueOrDefault(request.PointId)
                ?? (DeviceTarget?)bacnetTargets.GetValueOrDefault(request.PointId);
            // 只有 BACnet 物件有優先權可以交還
            if (request.Kind == EquipmentControlKind.Release && equipmentTarget is not BacnetTarget)
            {
                Reject(audit, ControlReasons.NotReleasable);
                continue;
            }

            if (equipmentTarget is not null)
            {
                Prepared? planned = await PrepareDeviceAsync(database, access, equipmentTarget, audit, request, token);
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
            prepared.Add(new Prepared(audit, request.Source, target, feedbackAddress, timeout));
        }

        // Commit every accepted or rejected request before any simulated write can occur.
        await database.SaveChangesAsync(token);
        await PointArmingControl.ApplyAsync(database, armings, clock.GetUtcNow(), token);
        // 依受理順序逐筆執行，後受理的命令覆蓋先前的值
        foreach (Prepared item in prepared)
        {
            if (!permit.Allowed)
            {
                Reject(item.Audit, ControlReasons.TrialEnded);
                continue;
            }

            if (item.Source == EquipmentCommandSource.Manual && !await AllowedManuallyAsync(access, item, token))
            {
                Reject(item.Audit, ControlReasons.Forbidden);
                continue;
            }

            await WriteAsync(database, item, token);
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

    /// <summary>已寫入的命令依受理順序覆蓋同一對象上一筆值不同的已寫入命令，含同一批受理者。</summary>
    private static async Task MarkOverriddenAsync(ScadaDbContext database, List<EquipmentControlAudit> batch,
        CancellationToken token)
    {
        Guid[] current = [.. batch.Select(item => item.Id)];
        foreach (IGrouping<(Guid PointId, string TargetKind), EquipmentControlAudit> target in batch
            .Where(item => item.Outcome == "written").GroupBy(item => (item.PointId, item.TargetKind)))
        {
            (Guid pointId, string kind) = target.Key;
            EquipmentControlAudit? previous = await database.Set<EquipmentControlAudit>()
                .Where(item => item.PointId == pointId && item.TargetKind == kind
                    && item.Outcome == "written" && !current.Contains(item.Id))
                .OrderByDescending(item => item.AcceptedAt).FirstOrDefaultAsync(token);
            foreach (EquipmentControlAudit written in target)
            {
                if (previous is not null && previous.Value != written.Value)
                {
                    previous.OverriddenById = written.Id;
                }

                previous = written;
            }
        }
    }

    private Task<bool> AllowedManuallyAsync(RoleAccess access, Prepared item, CancellationToken token) =>
        item.Equipment is { } target
            ? CanOnDeviceAsync(access, item.Audit.Actor, target, item.Audit.Value, item.Audit.TargetKind == ReleaseKind, token)
            : CanWriteManuallyAsync(access, item.Audit.Actor, item.Target, item.Audit.Value, token);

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

        if (item.Bacnet is not null)
        {
            await WriteBacnetAsync(database, item, token);
            return;
        }

        driver.SetReading(item.Target.Address, item.Audit.Value);
        item.Audit.ExecutedAt = clock.GetUtcNow();
        item.Audit.Outcome = "written";
        await database.SaveChangesAsync(token);
        long started = clock.GetTimestamp();
        do
        {
            item.Audit.ObservedValue = await driver.ReadAsync(item.FeedbackAddress, token);
            if (item.Audit.ObservedValue == item.Audit.Value)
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
    /// 設備點位的控制目標：點位的解碼規則反推要寫入的內容。授權與稽核以設備為單位。
    /// </summary>
    private abstract record DeviceTarget(Guid PointId, Guid EquipmentId, PointDecodingRule Rule, bool Pulse,
        Guid FeedbackPointId, TimeSpan Timeout, bool HasStates);

    /// <summary>寫到起始位址所在模組的連線與 Unit ID。</summary>
    private sealed record ModbusTarget(EquipmentPoint Setting, PointDecodingRule Rule, ModbusConnection Connection,
        ModbusDevice Module, ModbusPoint Start, bool HasStates)
        : DeviceTarget(Setting.PointId, Setting.EquipmentId, Rule, Setting.Pulse,
            Setting.FeedbackPointId ?? Setting.PointId, FeedbackTimeout(Setting), HasStates);

    private sealed record ModbusWrite(ModbusTarget Target, ControlPlan Plan);

    private sealed record Target(Guid PointId, Guid DeviceId, string Address);
    private sealed record Prepared(EquipmentControlAudit Audit, EquipmentCommandSource Source, Target Target,
        string FeedbackAddress, TimeSpan Timeout, ModbusWrite? Modbus = null, BacnetWrite? Bacnet = null)
    {
        public DeviceTarget? Equipment => (DeviceTarget?)Modbus?.Target ?? Bacnet?.Target;
    }

    /// <summary>
    /// 可控制的設備點位各自接受的動作（pulse 表示按鈕送出）：按鈕只能送出，其他對象的值須符合解碼規則。
    /// 與控制入口讀取相同的資料庫控制設定；不在結果中的點位不是可控制的設備點位。
    /// </summary>
    internal static async Task<Dictionary<Guid, Func<bool, double, bool>>> EquipmentActionsAsync(ScadaDbContext database,
        Guid[] ids, CancellationToken token) =>
        (await ModbusTargetsAsync(database, ids, token)).Values.Cast<DeviceTarget>()
            .Concat((await BacnetTargetsAsync(database, ids, token)).Values)
            .ToDictionary(target => target.PointId,
                target => (Func<bool, double, bool>)((pulse, value) =>
                    pulse == target.Pulse && ControlEncoder.Accepts(target.Rule, value)));

    private static TimeSpan FeedbackTimeout(EquipmentPoint setting) =>
        TimeSpan.FromMilliseconds(Math.Clamp(setting.FeedbackTimeoutMs ?? 1000, 100, 60000));

    /// <summary>可控制點位的設定與解碼規則；沒有解碼規則的點位不能控制。</summary>
    private static async Task<List<(EquipmentPoint Setting, PointDecodingRule Rule, bool HasStates)>> WritableSettingsAsync(
        ScadaDbContext database, Guid[] ids, CancellationToken token)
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
        HashSet<Guid> withStates = [.. await database.Set<PointState>().AsNoTracking()
            .Where(item => writable.Contains(item.PointId)).Select(item => item.PointId).Distinct().ToListAsync(token)];
        return [.. settings.Where(setting => rules.ContainsKey(setting.PointId))
            .Select(setting => (setting, rules[setting.PointId], withStates.Contains(setting.PointId)))];
    }

    /// <summary>可寫入的 Modbus 設備點位：解碼規則與起始位址所在的連線與模組。</summary>
    private static async Task<Dictionary<Guid, ModbusTarget>> ModbusTargetsAsync(ScadaDbContext database, Guid[] ids,
        CancellationToken token)
    {
        List<(EquipmentPoint Setting, PointDecodingRule Rule, bool HasStates)> settings = await WritableSettingsAsync(database, ids, token);
        Guid[] starts = [.. settings.Select(item => item.Rule.Sources[0]).Distinct()];
        var locations = (await (
            from point in database.Set<Point>().AsNoTracking()
            join address in database.Set<ModbusPoint>().AsNoTracking() on point.Id equals address.PointId
            join module in database.Set<ModbusDevice>().AsNoTracking() on point.DeviceId equals module.DeviceId
            join connection in database.Set<ModbusConnection>().AsNoTracking() on module.ConnectionId equals connection.Id
            where starts.Contains(point.Id) && point.Enabled
            select new { point.Id, address, module, connection }).ToListAsync(token)).ToDictionary(item => item.Id);
        return settings.Where(item => locations.ContainsKey(item.Rule.Sources[0])).ToDictionary(item => item.Setting.PointId,
            item =>
            {
                var location = locations[item.Rule.Sources[0]];
                return new ModbusTarget(item.Setting, item.Rule, location.connection, location.module, location.address,
                    item.HasStates);
            });
    }

    /// <summary>授權用的控制動作：開關寫 1 為啟動、寫 0 為停止，其餘（數值、代碼對照）為調整設定值。</summary>
    private static string ActionFor(DeviceTarget target, double value) =>
        IsSwitch(target) ? value == 1 ? RoleActions.ControlStart : RoleActions.ControlStop : RoleActions.ControlSetpoint;

    private static bool IsSwitch(DeviceTarget target) =>
        target.Rule.Mode is PointDecodingMode.Direct or PointDecodingMode.RegisterBit && !target.HasStates;

    /// <summary>交還開關點位後設備可能啟動或停止，兩種權限都要有。</summary>
    private static async Task<bool> CanOnDeviceAsync(RoleAccess access, string actor, DeviceTarget target, double value,
        bool release, CancellationToken token)
    {
        if (!release || !IsSwitch(target))
        {
            return await access.CanOnEquipmentAsync(actor, target.EquipmentId, ActionFor(target, value), token);
        }

        return await access.CanOnEquipmentAsync(actor, target.EquipmentId, RoleActions.ControlStart, token)
            && await access.CanOnEquipmentAsync(actor, target.EquipmentId, RoleActions.ControlStop, token);
    }

    /// <summary>模擬點位的手動動作鍵：start、stop 為啟動、停止，其餘為調整設定值。</summary>
    private static string ActionFor(string manualAction) => manualAction switch
    {
        "start" => RoleActions.ControlStart,
        "stop" => RoleActions.ControlStop,
        _ => RoleActions.ControlSetpoint
    };

    /// <summary>
    /// 檢查設備點位的控制並反推寫入內容；不可控制、值無法寫入（超出範圍、不在代碼對照內、按鈕只能送出開）
    /// 或沒有授權時為 null。交還沒有值，不檢查值的內容。
    /// </summary>
    private static async Task<Prepared?> PrepareDeviceAsync(ScadaDbContext database, RoleAccess access, DeviceTarget target,
        EquipmentControlAudit audit, EquipmentControlRequest request, CancellationToken token)
    {
        bool release = request.Kind == EquipmentControlKind.Release;
        if (!Enum.IsDefined(request.Source)
            || (!release && (!double.IsFinite(request.Value) || (target.Pulse && request.Value != 1))))
        {
            return null;
        }

        ModbusWrite? modbusWrite = null;
        BacnetWrite? bacnetWrite = null;
        if (target is ModbusTarget register)
        {
            modbusWrite = await EncodeModbusAsync(database, register, request.Value, token);
        }
        else if (target is BacnetTarget item)
        {
            bacnetWrite = EncodeBacnet(item, release, request.Value);
        }

        if (modbusWrite is null && bacnetWrite is null)
        {
            return null;
        }

        if (request.Source == EquipmentCommandSource.Manual
            && !await CanOnDeviceAsync(access, request.Actor, target, request.Value, release, token))
        {
            audit.Reason = ControlReasons.Forbidden;
            return null;
        }

        if (!release && await database.Set<EquipmentLighting>().AsNoTracking().AnyAsync(row => row.EquipmentId == target.EquipmentId
            && row.ColorTempPointId == request.PointId && row.ColorTempMode == "stepless"
            && (request.Value < row.ColorTempMin || request.Value > row.ColorTempMax), token))
        {
            audit.Reason = ControlReasons.OutOfRange;
            return null;
        }

        return new Prepared(audit, request.Source, new Target(request.PointId, target.EquipmentId, ""), "", target.Timeout,
            modbusWrite, bacnetWrite);
    }

    private static async Task<ModbusWrite?> EncodeModbusAsync(ScadaDbContext database, ModbusTarget target, double value,
        CancellationToken token)
    {
        Guid[] scaleIds = [.. target.Rule.SourceIds().Except(target.Rule.Sources)];
        Dictionary<Guid, double> scales = [];
        foreach (Guid id in scaleIds)
        {
            PointSample? latest = await database.Set<PointSample>().AsNoTracking().Where(sample => sample.PointId == id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefaultAsync(token);
            if (latest is { Quality: "good", Value: double scale })
            {
                scales[id] = scale;
            }
        }

        return ControlEncoder.Encode(target.Rule, value, scales) is ControlPlan plan && IsWritableArea(plan, target.Start.Area)
            ? new ModbusWrite(target, plan) : null;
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
        await ConfirmAsync(database, item.Audit, target, token);
    }

    /// <summary>等實際值點位讀到要求的值；逾時未達成為 timedOut。</summary>
    private async Task ConfirmAsync(ScadaDbContext database, EquipmentControlAudit audit, DeviceTarget target,
        CancellationToken token)
    {
        double requested = audit.Value;
        long started = clock.GetTimestamp();
        do
        {
            PointSample? sample = await database.Set<PointSample>().AsNoTracking()
                .Where(row => row.PointId == target.FeedbackPointId).OrderByDescending(row => row.SampledAt)
                .FirstOrDefaultAsync(token);
            if (sample is { Quality: "good", Value: double observed })
            {
                audit.ObservedValue = observed;
                if (Math.Abs(observed - requested) <= Math.Max(1e-6, Math.Abs(requested) * 1e-6))
                {
                    audit.Feedback = "confirmed";
                    return;
                }
            }

            await Task.Delay(TimeSpan.FromMilliseconds(100), clock, token);
        }
        while (clock.GetElapsedTime(started) < target.Timeout);

        audit.Feedback = "timedOut";
        audit.Reason = ControlReasons.TimedOut;
    }

    public override void Dispose()
    {
        accepting.Dispose();
        base.Dispose();
    }

    private sealed record Submission(EquipmentControlRequest Request, DateTimeOffset AcceptedAt)
    {
        public TaskCompletionSource<EquipmentControlAudit> Result { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Equipment command dispatch failed.")]
    private static partial void LogDispatchFailed(ILogger logger, Exception error);
}
