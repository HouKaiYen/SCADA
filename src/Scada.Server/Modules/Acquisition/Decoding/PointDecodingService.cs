using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Modules.Acquisition.Decoding;

internal sealed class PointDecodingService(ScadaDbContext database)
{
    internal sealed record Edit(int Revision, PointDecodingRule? Rule, Guid? DeviceId = null, string? Name = null);
    private sealed record PreviewInput(Guid Id, bool Enabled, PointSample? Latest);

    public async Task<OperationResult> GetAsync(Guid id, CancellationToken token)
    {
        PointDecodingConfiguration? configuration = await database.Set<PointDecodingConfiguration>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.PointId == id, token);
        return configuration is null ? OperationResult.Missing : Result(configuration);
    }

    public async Task<OperationResult> PreviewAsync(PointDecodingRule? rule, CancellationToken token)
    {
        if (rule is null || !rule.IsValid())
        {
            return OperationResult.Invalid;
        }

        Guid[] ids = rule.SourceIds().Distinct().ToArray();
        if (!await HasSourcesAsync(ids, token))
        {
            return OperationResult.Invalid;
        }

        DbSet<PointSample> samples = database.Set<PointSample>();
        List<PreviewInput> inputs = await database.Set<EquipmentData.Point>().AsNoTracking().Where(point => ids.Contains(point.Id))
            .Select(point => new PreviewInput(point.Id, point.Enabled, samples.Where(sample => sample.PointId == point.Id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefault())).ToListAsync(token);
        Dictionary<Guid, PointSample> current = inputs.Where(input => input.Enabled && input.Latest is not null)
            .ToDictionary(input => input.Id, input => input.Latest!);
        return OperationResult.Completed(new
        {
            sources = ids.Select(id => new
            {
                pointId = id,
                value = current.GetValueOrDefault(id)?.Value,
                quality = current.GetValueOrDefault(id)?.Quality ?? PointDecoder.Indeterminate
            }),
            result = PointDecoder.Evaluate(rule, current)
        });
    }

    public async Task<OperationResult> SaveAsync(Guid id, Edit input, CancellationToken token)
    {
        PointDecodingRule? rule = input.Rule;
        if (id == Guid.Empty || rule is null || !rule.IsValid() || rule.SourceIds().Contains(id)
            || !await HasSourcesAsync(rule.SourceIds().Distinct().ToArray(), token))
        {
            return OperationResult.Invalid;
        }

        EquipmentData.Point? point = await database.Set<EquipmentData.Point>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == id, token);
        if (point is { IsCalculated: false })
        {
            return OperationResult.Invalid;
        }

        PointDecodingConfiguration? configuration = await database.Set<PointDecodingConfiguration>()
            .SingleOrDefaultAsync(item => item.PointId == id, token);
        if (input.Revision != (configuration?.Revision ?? 0) || input.Revision == int.MaxValue)
        {
            return OperationResult.Conflict;
        }

        if (point is null)
        {
            string? name = input.Name?.Trim();
            if (name is not { Length: > 0 and <= 160 } || input.DeviceId is not Guid deviceId
                || !await database.Set<EquipmentData.Device>().AnyAsync(device => device.Id == deviceId, token))
            {
                return OperationResult.Invalid;
            }
            database.Add(new EquipmentData.Point(id, deviceId, name, Enabled: true, IsCalculated: true));
        }
        else if (input.DeviceId is not null || input.Name is not null)
        {
            return OperationResult.Invalid;
        }

        string definition = PointDecodingConfiguration.WriteRule(rule);
        if (configuration is null)
        {
            configuration = new PointDecodingConfiguration { PointId = id, Revision = 1, Definition = definition };
            database.Add(configuration);
        }
        else
        {
            configuration.Revision++;
            configuration.Definition = definition;
        }

        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateException error) when (error is DbUpdateConcurrencyException
            || error.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return OperationResult.Conflict;
        }

        return Result(configuration);
    }

    private async Task<bool> HasSourcesAsync(Guid[] ids, CancellationToken token) =>
        await database.Set<EquipmentData.Point>().CountAsync(point => ids.Contains(point.Id) && !point.IsCalculated, token) == ids.Length;

    private static OperationResult Result(PointDecodingConfiguration configuration) =>
        OperationResult.Completed(new { configuration.PointId, configuration.Revision, rule = configuration.ReadRule() });
}
