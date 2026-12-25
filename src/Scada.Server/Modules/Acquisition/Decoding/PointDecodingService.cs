using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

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

    /// <summary>不可判定的點位中，屬於未定義多位元組合者的組合位元（依來源目前讀值）。</summary>
    public async Task<IReadOnlyDictionary<Guid, string>> UndefinedCombinationsAsync(Guid[] pointIds, CancellationToken token)
    {
        Dictionary<Guid, PointDecodingRule> combos = (await database.Set<PointDecodingConfiguration>().AsNoTracking()
                .Where(item => pointIds.Contains(item.PointId)).ToListAsync(token))
            .Select(item => (item.PointId, Rule: item.ReadRule()))
            .Where(item => item.Rule.Mode == PointDecodingMode.BitCombo)
            .ToDictionary(item => item.PointId, item => item.Rule);
        if (combos.Count == 0)
        {
            return new Dictionary<Guid, string>();
        }

        Dictionary<Guid, PointSample> current = await CurrentSamplesAsync(
            [.. combos.Values.SelectMany(rule => rule.Sources).Distinct()], token);
        return combos.Select(item => (item.Key, Bits: PointDecoder.UndefinedCombination(item.Value, current)))
            .Where(item => item.Bits is not null)
            .ToDictionary(item => item.Key, item => item.Bits!);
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

        Dictionary<Guid, PointSample> current = await CurrentSamplesAsync(ids, token);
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

        Point? point = await database.Set<Point>().AsNoTracking()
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
                || !await database.Set<Device>().AnyAsync(device => device.Id == deviceId, token))
            {
                return OperationResult.Invalid;
            }
            database.Add(new Point(id, deviceId, name, Enabled: true, IsCalculated: true));
        }
        else if (input.DeviceId is not null || input.Name is not null)
        {
            return OperationResult.Invalid;
        }

        if (configuration is null)
        {
            configuration = new PointDecodingConfiguration { PointId = id, Revision = 1, Definition = "{}" };
            database.Add(configuration);
        }
        else
        {
            configuration.Revision++;
        }
        configuration.WriteRule(rule);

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

    /// <summary>啟用中點位的最新取樣；停用或尚無取樣的點位不列入。</summary>
    private async Task<Dictionary<Guid, PointSample>> CurrentSamplesAsync(Guid[] ids, CancellationToken token)
    {
        DbSet<PointSample> samples = database.Set<PointSample>();
        List<PreviewInput> inputs = await database.Set<Point>().AsNoTracking().Where(point => ids.Contains(point.Id))
            .Select(point => new PreviewInput(point.Id, point.Enabled, samples.Where(sample => sample.PointId == point.Id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefault())).ToListAsync(token);
        return inputs.Where(input => input.Enabled && input.Latest is not null)
            .ToDictionary(input => input.Id, input => input.Latest!);
    }

    private async Task<bool> HasSourcesAsync(Guid[] ids, CancellationToken token) =>
        await database.Set<Point>().CountAsync(point => ids.Contains(point.Id) && !point.IsCalculated, token) == ids.Length;

    private static OperationResult Result(PointDecodingConfiguration configuration) =>
        OperationResult.Completed(new { configuration.PointId, configuration.Revision, rule = configuration.ReadRule() });
}
