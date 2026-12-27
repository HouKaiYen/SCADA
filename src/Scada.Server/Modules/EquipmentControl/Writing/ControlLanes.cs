using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.EquipmentControl.Permissions;
using Scada.Server.Modules.Licensing;

namespace Scada.Server.Modules.EquipmentControl.Writing;

/// <summary>一筆待寫入的命令，以及等待其結果的呼叫者。</summary>
internal sealed record QueuedWrite(Prepared Item, TaskCompletionSource<EquipmentControlAudit> Result);

/// <summary>
/// 每條通訊連線各自依受理順序寫入：一條連線斷線或很慢時，其他連線不受影響。寫入後另外等待回饋，
/// 不占住同一條連線的下一筆命令。
/// </summary>
internal sealed partial class ControlLanes(IServiceScopeFactory scopes, ManualControlAuthorization authorization,
    IEnumerable<IPointControlWriter> writers, FeedbackConfirmation confirmation, TimeProvider clock, IRunPermit permit,
    ILogger<ControlLanes> logger)
{
    private readonly Dictionary<Guid, Task> lanes = [];

    /// <summary>排在各連線尚未寫完的命令之後；只由控制服務的單一工作呼叫。</summary>
    public void Enqueue(IEnumerable<QueuedWrite> writes, CancellationToken token)
    {
        foreach (Guid idle in lanes.Where(lane => lane.Value.IsCompleted).Select(lane => lane.Key).ToArray())
        {
            lanes.Remove(idle);
        }

        foreach (IGrouping<Guid, QueuedWrite> line in writes.GroupBy(write => write.Item.Line))
        {
            lanes[line.Key] = RunAsync(lanes.GetValueOrDefault(line.Key, Task.CompletedTask), [.. line], token);
        }
    }

    /// <summary>服務停止時等待進行中的寫入與回饋結束。</summary>
    public async Task DrainAsync()
    {
        await Task.WhenAll(lanes.Values);
        await confirmation.DrainAsync();
    }

    /// <summary>已寫入的命令覆蓋同一對象上一筆值不同的已寫入命令。</summary>
    public static async Task MarkOverriddenAsync(ScadaDbContext database, EquipmentControlAudit written, CancellationToken token)
    {
        EquipmentControlAudit? previous = await database.Set<EquipmentControlAudit>()
            .Where(item => item.PointId == written.PointId && item.TargetKind == written.TargetKind
                && item.Outcome == "written" && item.AcceptedAt < written.AcceptedAt)
            .OrderByDescending(item => item.AcceptedAt).FirstOrDefaultAsync(token);
        if (previous is not null && previous.Value != written.Value)
        {
            previous.OverriddenById = written.Id;
        }
    }

    private async Task RunAsync(Task previous, QueuedWrite[] writes, CancellationToken token)
    {
        await previous.ConfigureAwait(ConfigureAwaitOptions.ForceYielding);
        foreach (QueuedWrite write in writes)
        {
            try
            {
                await ExecuteAsync(write, token);
            }
            catch (Exception error)
            {
                // 紀錄存不進資料庫或服務停止：只影響這一筆
                if (token.IsCancellationRequested)
                {
                    write.Result.TrySetCanceled(token);
                    continue;
                }

                LogExecuteFailed(logger, write.Item.Audit.PointId, error);
                write.Result.TrySetException(error);
            }
        }
    }

    private async Task ExecuteAsync(QueuedWrite write, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        EquipmentControlAudit audit = write.Item.Audit;
        database.Attach(audit);
        IPointControlWriter writer = writers.Single(writer => writer.Handles(write.Item));
        // 排隊期間試用可能結束、權限可能被取消
        string? refused = !permit.Allowed ? ControlReasons.TrialEnded
            : write.Item.Source == EquipmentCommandSource.Manual && !await authorization.AllowedManuallyAsync(
                scope.ServiceProvider.GetRequiredService<RoleAccess>(), write.Item, token) ? ControlReasons.Forbidden
            : null;
        if (refused is not null)
        {
            audit.Outcome = "rejected";
            audit.Reason = refused;
        }
        else if (await WriteAsync(writer, write.Item, token))
        {
            audit.ExecutedAt = clock.GetUtcNow();
            audit.Outcome = "written";
            await MarkOverriddenAsync(database, audit, CancellationToken.None);
        }
        else
        {
            audit.Outcome = "failed";
            audit.Reason = ControlReasons.WriteFailed;
        }

        // 已送到設備的命令，服務停止時仍要留下結果
        await database.SaveChangesAsync(CancellationToken.None);
        if (audit.Outcome == "written")
        {
            confirmation.Start(writer, write, token);
        }
        else
        {
            write.Result.TrySetResult(audit);
        }
    }

    /// <summary>一筆出錯不影響其他命令，例如序列埠被其他程式占用。</summary>
    private async Task<bool> WriteAsync(IPointControlWriter writer, Prepared item, CancellationToken token)
    {
        try
        {
            return await writer.WriteAsync(item, token);
        }
        catch (Exception error) when (!token.IsCancellationRequested)
        {
            LogWriteFailed(logger, item.Audit.PointId, error);
            return false;
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Writing point {PointId} failed.")]
    private static partial void LogWriteFailed(ILogger logger, Guid pointId, Exception error);

    [LoggerMessage(Level = LogLevel.Error, Message = "The command for point {PointId} could not be completed.")]
    private static partial void LogExecuteFailed(ILogger logger, Guid pointId, Exception error);
}
