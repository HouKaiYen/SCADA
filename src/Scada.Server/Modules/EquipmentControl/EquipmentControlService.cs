using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.Accounts;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl.Arming;
using Scada.Server.Modules.EquipmentControl.Permissions;
using Scada.Server.Modules.EquipmentControl.Writing;
using Scada.Server.Modules.Licensing;

namespace Scada.Server.Modules.EquipmentControl;

/// <summary>設備控制的共用入口：依受理順序檢查並建立控制紀錄，再交由各通訊連線寫入。</summary>
internal sealed partial class EquipmentControlService(IServiceScopeFactory scopes, SimulatedControlWriter simulated,
    ControlLanes lanes, TimeProvider clock, ILogger<EquipmentControlService> logger)
    : BackgroundService, IEquipmentControl
{
    /// <summary>交還設備自動控制的紀錄種類。</summary>
    internal const string ReleaseKind = "release";

    private readonly Channel<Submission> queue = Channel.CreateBounded<Submission>(
        new BoundedChannelOptions(256) { SingleReader = true });
    private readonly SemaphoreSlim accepting = new(1, 1);
    private DateTimeOffset lastAccepted;

    public async Task<EquipmentControlAudit> ExecuteAsync(EquipmentControlRequest request, CancellationToken cancellationToken)
    {
        Submission submission = await AcceptAsync(request, cancellationToken);
        return await submission.Result.Task.WaitAsync(cancellationToken);
    }

    public Task QueueAsync(EquipmentControlRequest request, CancellationToken cancellationToken) =>
        AcceptAsync(request, cancellationToken);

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

            await lanes.DrainAsync();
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
        List<QueuedWrite> writes = [];
        List<PointArmingControl.Prepared> armings = [];
        List<EquipmentControlAudit> audits = [];
        for (int index = 0; index < batch.Count; index++)
        {
            Submission submission = batch[index];
            EquipmentControlRequest request = submission.Request;
            EquipmentControlAudit audit = NewAudit(submission);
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

            Prepared? planned = equipmentTarget is not null
                ? await DeviceControlPreparation.PrepareDeviceAsync(database, access, equipmentTarget, audit, request, token)
                : await simulated.PrepareAsync(database, access, targets.GetValueOrDefault(request.PointId),
                    audit, request, token);
            if (planned is null)
            {
                Reject(audit);
            }
            else
            {
                writes.Add(new(planned, submission.Result));
            }
        }

        // Commit every accepted or rejected request before any simulated write can occur.
        await database.SaveChangesAsync(token);
        await PointArmingControl.ApplyAsync(database, armings, clock.GetUtcNow(), token);
        // 先存入結果，同一批的下一筆才查得到前一筆
        await database.SaveChangesAsync(token);
        foreach (EquipmentControlAudit armed in audits.Where(item => item.Outcome == "written"))
        {
            await ControlLanes.MarkOverriddenAsync(database, armed, token);
        }

        await database.SaveChangesAsync(token);
        // 交給各連線後，紀錄由寫入流程更新，不再經過這裡的資料庫內容
        database.ChangeTracker.Clear();
        lanes.Enqueue(writes, token);
        foreach (Submission submission in batch.ExceptBy(writes.Select(write => write.Result), item => item.Result))
        {
            submission.Result.TrySetResult(audits[batch.IndexOf(submission)]);
        }
    }

    /// <summary>每一筆受理的命令都先建立紀錄，是否寫入於檢查後填入。</summary>
    private static EquipmentControlAudit NewAudit(Submission submission)
    {
        EquipmentControlRequest request = submission.Request;
        return new(Guid.NewGuid(), request.PointId, request.Actor, request.Source.ToString(), request.Value,
            submission.AcceptedAt)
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
    }

    private static void Reject(EquipmentControlAudit audit, string reason = ControlReasons.InvalidTarget)
    {
        audit.Outcome = "rejected";
        audit.Reason ??= reason;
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
