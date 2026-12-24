using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

internal sealed partial class EquipmentInterlockWorker(IServiceScopeFactory scopes, IEquipmentControl control,
    TimeProvider clock, ILogger<EquipmentInterlockWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken token)
    {
        using PeriodicTimer timer = new(TimeSpan.FromMilliseconds(500), clock);
        while (await timer.WaitForNextTickAsync(token))
        {
            try
            {
                await PollAsync(token);
            }
            catch (Exception error) when (!token.IsCancellationRequested)
            {
                LogProcessingFailed(logger, error);
            }
        }
    }

    private async Task PollAsync(CancellationToken token)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        DbSet<EquipmentInterlockRule> rules = database.Set<EquipmentInterlockRule>();
        List<EquipmentInterlockRule> active = await rules.AsNoTracking().Where(rule => rule.Enabled)
            .OrderBy(rule => rule.Id).ToListAsync(token);
        List<EquipmentControlRequest> commands = [];
        foreach (EquipmentInterlockRule rule in active)
        {
            InterlockDefinition definition = rule.ReadDefinition();
            Guid[] ids = definition.Conditions.Select(condition => condition.PointId).Distinct().ToArray();
            Dictionary<Guid, double> values = await ReadValuesAsync(database, ids, token);
            bool? current = EquipmentInterlockEvaluation.Evaluate(definition.Conditions, definition.MatchAll, values);
            if (current is not bool next || next == rule.WasTrue)
            {
                continue;
            }

            int claimed = await rules.Where(candidate => candidate.Id == rule.Id && candidate.Enabled
                    && candidate.Revision == rule.Revision && candidate.WasTrue == rule.WasTrue)
                .ExecuteUpdateAsync(setters => setters.SetProperty(candidate => candidate.WasTrue, next), token);
            if (claimed == 1 && EquipmentInterlockEvaluation.ShouldDispatch(rule.WasTrue, current))
            {
                commands.AddRange(definition.Actions.Select(action => new EquipmentControlRequest(action.PointId,
                    action.Value, rule.Id.ToString(), EquipmentCommandSource.Interlock,
                    SourceName: "連動 " + rule.Id.ToString()[..8])));
            }
        }

        await Task.WhenAll(commands.Select(command => control.ExecuteAsync(command, token)));
    }

    private static async Task<Dictionary<Guid, double>> ReadValuesAsync(ScadaDbContext database, Guid[] ids,
        CancellationToken token)
    {
        DbSet<PointSample> samples = database.Set<PointSample>();
        List<PointSample?> latest = await database.Set<Point>().AsNoTracking()
            .Where(point => point.Enabled && ids.Contains(point.Id))
            .Select(point => samples.Where(sample => sample.PointId == point.Id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefault()).ToListAsync(token);
        return latest.OfType<PointSample>().Where(sample => sample.Quality == "good" && sample.Value.HasValue)
            .ToDictionary(sample => sample.PointId, sample => sample.Value!.Value);
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Equipment interlock processing failed.")]
    private static partial void LogProcessingFailed(ILogger logger, Exception error);
}
