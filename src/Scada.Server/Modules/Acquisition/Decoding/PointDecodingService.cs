using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.Decoding;

internal sealed class PointDecodingService(ScadaDbContext database)
{
    private sealed record CurrentInput(Guid Id, bool Enabled, PointSample? Latest);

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

    /// <summary>啟用中點位的最新取樣；停用或尚無取樣的點位不列入。</summary>
    private async Task<Dictionary<Guid, PointSample>> CurrentSamplesAsync(Guid[] ids, CancellationToken token)
    {
        DbSet<PointSample> samples = database.Set<PointSample>();
        List<CurrentInput> inputs = await database.Set<Point>().AsNoTracking().Where(point => ids.Contains(point.Id))
            .Select(point => new CurrentInput(point.Id, point.Enabled, samples.Where(sample => sample.PointId == point.Id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefault())).ToListAsync(token);
        return inputs.Where(input => input.Enabled && input.Latest is not null)
            .ToDictionary(input => input.Id, input => input.Latest!);
    }
}
