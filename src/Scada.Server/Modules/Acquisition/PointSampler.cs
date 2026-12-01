using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Modules.Acquisition;

internal sealed class PointSampler(
    IServiceScopeFactory scopes, IPointReader reader, TimeProvider clock, ILogger<PointSampler> logger) : BackgroundService
{
    private sealed record Target(Guid PointId, string Address, PointSample? Previous);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using PeriodicTimer timer = new(TimeSpan.FromSeconds(1), clock);
        do
        {
            try
            {
                await SampleAsync(stoppingToken);
            }
            catch (Exception error) when (error is NpgsqlException or DbUpdateException)
            {
                logger.LogWarning(error, "Unable to save SCADA samples.");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task SampleAsync(CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        DbSet<PointSample> samples = database.Set<PointSample>();
        List<Target> targets = await (
            from binding in database.Set<EquipmentData.PointBinding>()
            join point in database.Set<EquipmentData.Point>() on binding.PointId equals point.Id
            join device in database.Set<EquipmentData.Device>() on point.DeviceId equals device.Id
            where point.Enabled && !point.IsCalculated && device.Protocol == "simulation"
            select new Target(point.Id, binding.Address, samples.Where(sample => sample.PointId == point.Id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefault()))
            .AsNoTracking().ToListAsync(cancellationToken);

        foreach (Target target in targets)
        {
            double? value = await reader.ReadAsync(target.Address, cancellationToken);
            string quality = value.HasValue ? "good" : "communicationLost";
            PointSample? previous = target.Previous;
            if (previous is not null && previous.Value == value && previous.Quality == quality)
            {
                continue;
            }

            DateTime sampledAt = clock.GetUtcNow().UtcDateTime;
            if (previous is not null)
            {
                DateTime nextTimestamp = previous.SampledAt.AddTicks(TimeSpan.TicksPerMicrosecond);
                if (sampledAt < nextTimestamp)
                {
                    sampledAt = nextTimestamp;
                }
            }
            samples.Add(new PointSample(target.PointId, sampledAt, value, quality));
        }
        await database.SaveChangesAsync(cancellationToken);
    }
}
