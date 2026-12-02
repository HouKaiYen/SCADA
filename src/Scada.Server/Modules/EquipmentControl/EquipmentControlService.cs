using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;

namespace Scada.Server.Modules.EquipmentControl;

internal sealed class EquipmentControlService(IServiceScopeFactory scopes, IConfiguration configuration,
    SimulatedPointDriver driver, TimeProvider clock, ILogger<EquipmentControlService> logger)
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
                    logger.LogError(error, "Equipment command dispatch failed.");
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
        Guid[] points = batch.Select(item => item.Request.PointId).Distinct().ToArray();
        Dictionary<Guid, Target> targets = await (
            from binding in database.Set<EquipmentData.PointBinding>().AsNoTracking()
            join point in database.Set<EquipmentData.Point>().AsNoTracking() on binding.PointId equals point.Id
            join device in database.Set<EquipmentData.Device>().AsNoTracking() on point.DeviceId equals device.Id
            where points.Contains(point.Id) && point.Enabled && !point.IsCalculated && device.Protocol == "simulation"
            select new Target(point.Id, device.Id, binding.Address)).ToDictionaryAsync(item => item.PointId, token);

        List<Prepared> prepared = [];
        List<EquipmentControlAudit> audits = [];
        for (int index = 0; index < batch.Count; index++)
        {
            Submission submission = batch[index];
            EquipmentControlRequest request = submission.Request;
            EquipmentControlAudit audit = new(Guid.NewGuid(), request.PointId, request.Actor, request.Source.ToString(),
                request.Value, submission.AcceptedAt);
            audits.Add(audit);
            database.Add(audit);
            IConfigurationSection settings = configuration.GetSection($"EquipmentControl:Points:{request.PointId}");
            string[] roles = settings.GetSection("ManualRoles").Get<string[]>() ?? [];
            if (!double.IsFinite(request.Value) || !Enum.IsDefined(request.Source)
                || !targets.TryGetValue(request.PointId, out Target? target) || !settings.GetValue<bool>("Writable")
                || (request.Source == EquipmentCommandSource.Manual && !roles.Contains(request.Role, StringComparer.Ordinal)))
            {
                audit.Outcome = "rejected";
                continue;
            }

            Guid feedbackId = settings.GetValue<Guid?>("FeedbackPointId") ?? request.PointId;
            string? feedbackAddress = await FeedbackAddressAsync(database, target.DeviceId, feedbackId, token);
            if (feedbackAddress is null)
            {
                audit.Outcome = "rejected";
                continue;
            }

            TimeSpan timeout = TimeSpan.FromMilliseconds(Math.Clamp(settings.GetValue("FeedbackTimeoutMs", 1000), 50, 10000));
            prepared.Add(new Prepared(new PendingEquipmentCommand(audit.Id, request.PointId, request.Value, request.Source, index),
                audit, target, feedbackAddress, timeout));
        }

        // Commit every accepted or rejected request before any simulated write can occur.
        await database.SaveChangesAsync(token);
        Dictionary<Guid, Prepared> byId = prepared.ToDictionary(item => item.Pending.CommandId);
        foreach (IGrouping<Guid, Prepared> device in prepared.GroupBy(item => item.Target.DeviceId))
        {
            EquipmentCommandDecision decision = GetPriority(device.Key).ResolveConflict(device.Select(item => item.Pending).ToArray());
            foreach (PendingEquipmentCommand displaced in decision.Superseded)
            {
                byId[displaced.CommandId].Audit.Outcome = "superseded";
            }
            foreach (PendingEquipmentCommand eligible in decision.Eligible)
            {
                await WriteAsync(database, byId[eligible.CommandId], token);
            }
        }

        await database.SaveChangesAsync(token);
        for (int index = 0; index < batch.Count; index++)
        {
            batch[index].Result.TrySetResult(audits[index]);
        }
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
        (from binding in database.Set<EquipmentData.PointBinding>().AsNoTracking()
         join point in database.Set<EquipmentData.Point>().AsNoTracking() on binding.PointId equals point.Id
         where point.Id == pointId && point.DeviceId == deviceId && point.Enabled && !point.IsCalculated
         select binding.Address).SingleOrDefaultAsync(token);

    private async Task WriteAsync(ScadaDbContext database, Prepared item, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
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
    }

    private sealed record Target(Guid PointId, Guid DeviceId, string Address);
    private sealed record Prepared(PendingEquipmentCommand Pending, EquipmentControlAudit Audit, Target Target,
        string FeedbackAddress, TimeSpan Timeout);

    private sealed record Submission(EquipmentControlRequest Request, DateTimeOffset AcceptedAt)
    {
        public TaskCompletionSource<EquipmentControlAudit> Result { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }
}
