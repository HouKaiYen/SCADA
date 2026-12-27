using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Acquisition.Sampling;
using Scada.Server.Modules.EquipmentControl.Arming;
using Scada.Server.Modules.EquipmentControl.Permissions;
using Scada.Server.Modules.EquipmentControl.Targets;
using Scada.Server.Modules.EquipmentControl.Writing;
using Scada.Server.Modules.Licensing;

namespace Scada.Server.Modules.EquipmentControl;

/// <summary>設備控制的共用入口：依受理順序排入佇列、整批檢查並寫入，結果留下控制紀錄。</summary>
internal sealed partial class EquipmentControlService(IServiceScopeFactory scopes, IConfiguration configuration,
    SimulatedPointDriver driver, ModbusDriver modbus, BacnetDriver bacnet, TimeProvider clock, IRunPermit permit,
    ILogger<EquipmentControlService> logger)
    : BackgroundService, IEquipmentControl
{
    /// <summary>交還設備自動控制的紀錄種類。</summary>
    internal const string ReleaseKind = "release";

    private readonly Channel<Submission> queue = Channel.CreateBounded<Submission>(
        new BoundedChannelOptions(256) { SingleReader = true });
    private readonly SemaphoreSlim accepting = new(1, 1);
    private DateTimeOffset lastAccepted;
    private readonly ManualControlAuthorization authorization = new(configuration);
    private readonly SimulatedControlWriter simulatedWriter = new(driver, clock);
    private readonly ModbusControlWriter modbusWriter = new(modbus, new FeedbackConfirmation(clock), clock);
    private readonly BacnetControlWriter bacnetWriter = new(bacnet, new FeedbackConfirmation(clock), clock);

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
        Dictionary<Guid, Target> targets = await ControlTargetReader.SimulatedTargetsAsync(database, points, token);

        Guid[] physical = [.. points.Where(id => !targets.ContainsKey(id))];
        Dictionary<Guid, ModbusTarget> modbusTargets = await ControlTargetReader.ModbusTargetsAsync(database, physical, token);
        Dictionary<Guid, BacnetTarget> bacnetTargets = await ControlTargetReader.BacnetTargetsAsync(database, physical, token);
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
                Prepared? planned = await DeviceControlPreparation.PrepareDeviceAsync(database, access, equipmentTarget, audit, request, token);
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
                && !await authorization.CanWriteManuallyAsync(access, request.Actor, target, request.Value, token))
            {
                Reject(audit, ControlReasons.Forbidden);
                continue;
            }

            Guid feedbackId = settings.GetValue<Guid?>("FeedbackPointId") ?? request.PointId;
            string? feedbackAddress = await ControlTargetReader.FeedbackAddressAsync(database, target.DeviceId, feedbackId, token);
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

            if (item.Source == EquipmentCommandSource.Manual && !await authorization.AllowedManuallyAsync(access, item, token))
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

    private async Task WriteAsync(ScadaDbContext database, Prepared item, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        if (item.Modbus is not null)
        {
            await modbusWriter.WriteModbusAsync(database, item, token);
            return;
        }

        if (item.Bacnet is not null)
        {
            await bacnetWriter.WriteBacnetAsync(database, item, token);
            return;
        }
        await simulatedWriter.WriteSimulatedAsync(database, item, token);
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
