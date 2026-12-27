using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.Writing;

/// <summary>寫入後等待設備回報目標值，結果記在控制紀錄；各筆命令同時等待，互不影響。</summary>
internal sealed partial class FeedbackConfirmation(IServiceScopeFactory scopes, TimeProvider clock,
    ILogger<FeedbackConfirmation> logger) : IDisposable
{
    private static readonly TimeSpan Interval = TimeSpan.FromMilliseconds(100);

    private readonly Lock gate = new();
    private readonly List<Pending> pending = [];
    // 同一輪採集可能讓許多命令同時得到回饋，限制同時存檔的數量
    private readonly SemaphoreSlim saving = new(4);

    /// <summary>實體設備的回饋：採集到的目前值，品質不良時視為沒有回饋。</summary>
    public static double? Reading(CurrentReadings readings, Prepared item) =>
        readings.Find(item.Equipment!.FeedbackPointId) is { Quality: "good", Value: double value } ? value : null;

    /// <summary>
    /// 開始等待；目前的讀值已相符時立即確認。同一點位先前仍在等待、目標不同的命令不再等待：
    /// 它們的值已被改寫，不會再出現。
    /// </summary>
    public void Start(IPointControlWriter writer, QueuedWrite write, CancellationToken token)
    {
        Pending item = new(writer, write);
        lock (gate)
        {
            foreach (Pending earlier in pending.Where(other => other.IsReplacedBy(item)))
            {
                earlier.Replaced = true;
            }

            pending.Add(item);
        }

        item.Completion = RunAsync(item, token);
    }

    public Task DrainAsync()
    {
        lock (gate)
        {
            return Task.WhenAll(pending.Select(item => item.Completion).ToArray());
        }
    }

    public void Dispose() => saving.Dispose();

    private async Task RunAsync(Pending item, CancellationToken token)
    {
        TaskCompletionSource<EquipmentControlAudit> result = item.Write.Result;
        try
        {
            await WaitAsync(item, token);
            await SaveAsync(item.Audit, token);
            result.TrySetResult(item.Audit);
        }
        catch (Exception error)
        {
            if (token.IsCancellationRequested)
            {
                result.TrySetCanceled(token);
                return;
            }

            LogConfirmFailed(logger, item.Audit.PointId, error);
            result.TrySetException(error);
        }
        finally
        {
            lock (gate)
            {
                pending.Remove(item);
            }
        }
    }

    private async Task WaitAsync(Pending item, CancellationToken token)
    {
        EquipmentControlAudit audit = item.Audit;
        // 交還後的值由設備自己決定，沒有可確認的目標值
        if (audit.TargetKind == EquipmentControlService.ReleaseKind)
        {
            return;
        }

        long started = clock.GetTimestamp();
        while (!item.Replaced)
        {
            if (await ObserveAsync(item, token) is double observed)
            {
                audit.ObservedValue = observed;
                if (Math.Abs(observed - audit.Value) <= Math.Max(1e-6, Math.Abs(audit.Value) * 1e-6))
                {
                    audit.Feedback = "confirmed";
                    return;
                }
            }

            if (clock.GetElapsedTime(started) >= item.Write.Item.Timeout)
            {
                audit.Feedback = "timedOut";
                audit.Reason = ControlReasons.TimedOut;
                return;
            }

            await Task.Delay(Interval, clock, token);
        }
    }

    /// <summary>讀取回饋出錯時視為這次沒有讀值，繼續等到逾時。</summary>
    private async Task<double?> ObserveAsync(Pending item, CancellationToken token)
    {
        try
        {
            return await item.Writer.ObserveAsync(item.Write.Item, token);
        }
        catch (Exception error) when (!token.IsCancellationRequested)
        {
            LogConfirmFailed(logger, item.Audit.PointId, error);
            return null;
        }
    }

    /// <summary>只更新回饋欄位，不覆寫同時標示的覆蓋紀錄。</summary>
    private async Task SaveAsync(EquipmentControlAudit audit, CancellationToken token)
    {
        await saving.WaitAsync(token);
        try
        {
            await using AsyncServiceScope scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<ScadaDbContext>().Set<EquipmentControlAudit>()
                .Where(item => item.Id == audit.Id)
                .ExecuteUpdateAsync(setters => setters.SetProperty(item => item.Feedback, audit.Feedback)
                    .SetProperty(item => item.ObservedValue, audit.ObservedValue)
                    .SetProperty(item => item.Reason, audit.Reason), token);
        }
        finally
        {
            saving.Release();
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Confirming the feedback of point {PointId} failed.")]
    private static partial void LogConfirmFailed(ILogger logger, Guid pointId, Exception error);

    private sealed class Pending(IPointControlWriter writer, QueuedWrite write)
    {
        private volatile bool replaced;

        public IPointControlWriter Writer => writer;
        public QueuedWrite Write => write;
        public EquipmentControlAudit Audit => write.Item.Audit;
        public Task Completion { get; set; } = Task.CompletedTask;
        public bool Replaced { get => replaced; set => replaced = value; }

        public bool IsReplacedBy(Pending later) => Audit.PointId == later.Audit.PointId
            && (Audit.TargetKind != later.Audit.TargetKind || Audit.Value != later.Audit.Value);
    }
}
