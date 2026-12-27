using Scada.Server.Modules.Reliability.Calculation;
using Scada.Server.Modules.Points;
using Microsoft.Extensions.Caching.Memory;
using Scada.Server.Modules.Reliability;

namespace Scada.Server.Tests.Reliability.Calculation;

public sealed class ReliabilityTotalsTests : IDisposable
{
    private static readonly DateTime Start = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
    private readonly MemoryCache cache = new(new MemoryCacheOptions());
    private readonly List<(DateTime From, DateTime To)> reads = [];

    public void Dispose() => cache.Dispose();

    [Fact]
    public async Task IncrementalTotalsMatchFullCalculation()
    {
        ReliabilityBinding binding = Binding();
        PointSample[] samples = [.. Samples(binding, TimeSpan.FromDays(75))];
        ReliabilityTotals totals = new(cache);

        // 起點刻意不落在整點，並跨過分段長度
        foreach (double hours in new[] { 0.4, 5.3, 49.7, 1000.1, 1000.2, 1790.9 })
        {
            DateTime to = Start.AddHours(hours);
            ReliabilityReport expected = ReliabilityCalculation.Calculate(binding, Start, to,
                [.. Between(samples, binding.OperatingPointId, Start, to)],
                [.. Between(samples, binding.FaultPointId, Start, to)]);
            ReliabilityTotal actual = await totals.AccumulateAsync(binding, Start, to, to, Load(samples));

            Assert.Equal(expected.Operating, actual.Operating);
            Assert.Equal(expected.Overload, actual.Overload);
            Assert.Equal(expected.Offline, actual.Offline);
            Assert.NotEqual(TimeSpan.Zero, actual.Operating);
        }
    }

    [Fact]
    public async Task LaterCallsReadOnlyRecentSamples()
    {
        ReliabilityBinding binding = Binding();
        PointSample[] samples = [.. Samples(binding, TimeSpan.FromDays(75))];
        ReliabilityTotals totals = new(cache);
        DateTime first = Start.AddDays(70);
        await totals.AccumulateAsync(binding, Start, first, first, Load(samples));
        // 第一次分段讀取，不把全部歷史一次放進記憶體
        Assert.All(reads, read => Assert.True(read.To - read.From <= TimeSpan.FromDays(32)));

        reads.Clear();
        DateTime second = first.AddMinutes(1);
        await totals.AccumulateAsync(binding, Start, second, second, Load(samples));

        Assert.NotEmpty(reads);
        Assert.All(reads, read => Assert.True(read.From >= first.AddHours(-2)));
    }

    [Fact]
    public async Task ChangedBindingIsCalculatedFromItsOwnSamples()
    {
        ReliabilityBinding binding = Binding();
        PointSample[] samples = [.. Samples(binding, TimeSpan.FromDays(3))];
        ReliabilityTotals totals = new(cache);
        DateTime to = Start.AddDays(3);
        ReliabilityTotal before = await totals.AccumulateAsync(binding, Start, to, to, Load(samples));

        // 運轉值改為 0 後，原本停止的時間才算運轉
        ReliabilityTotal after = await totals.AccumulateAsync(
            binding with { OperatingValue = 0 }, Start, to, to, Load(samples));

        Assert.NotEqual(before.Operating, after.Operating);
    }

    [Fact]
    public async Task CarryoverReplacesRemovedSamples()
    {
        ReliabilityBinding binding = Binding();
        PointSample[] samples = [.. Samples(binding, TimeSpan.FromDays(75))];
        DateTime to = Start.AddDays(75);
        DateTime through = Start.AddDays(40).AddMinutes(7);
        ReliabilityTotal expected = await new ReliabilityTotals(cache).AccumulateAsync(binding, Start, to, to, Load(samples));
        using MemoryCache removal = new(new MemoryCacheOptions());
        ReliabilityTotal carried = await new ReliabilityTotals(removal).AccumulateAsync(
            binding, Start, through, to, Load(samples));
        ReliabilityCarryover carryover = new()
        {
            EquipmentId = binding.EquipmentId,
            EffectiveAt = binding.EffectiveAt,
            Through = through,
            Operating = carried.Operating,
            Overload = carried.Overload,
            Offline = carried.Offline
        };
        // 每個點位保留界線前的最後一筆，其餘刪除
        PointSample[] kept = [.. samples.Where(sample => sample.SampledAt >= through
            || sample.SampledAt == samples.Where(other => other.PointId == sample.PointId && other.SampledAt < through)
                .Max(other => other.SampledAt))];

        using MemoryCache restarted = new(new MemoryCacheOptions());
        ReliabilityTotal actual = await new ReliabilityTotals(restarted).AccumulateAsync(
            binding, Start, to, to, Load(kept), carryover);

        Assert.True(kept.Length < samples.Length);
        Assert.Equal(expected, actual);
        // 計算到更早的時間時不可多算
        ReliabilityTotal earlier = await new ReliabilityTotals(restarted).AccumulateAsync(
            binding, Start, through, to, Load(kept), carryover);
        Assert.Equal(carried, earlier);
    }

    [Fact]
    public async Task EndedRevisionIsReadOnlyOnce()
    {
        ReliabilityBinding binding = Binding();
        PointSample[] samples = [.. Samples(binding, TimeSpan.FromDays(3))];
        ReliabilityTotals totals = new(cache);
        DateTime end = Start.AddDays(2);
        ReliabilityTotal first = await totals.AccumulateAsync(binding, Start, end, Start.AddDays(3), Load(samples));

        reads.Clear();
        ReliabilityTotal second = await totals.AccumulateAsync(binding, Start, end, Start.AddDays(4), Load(samples));

        Assert.Empty(reads);
        Assert.Equal(first, second);
    }

    private static ReliabilityBinding Binding() =>
        new(Guid.NewGuid(), Start, Guid.NewGuid(), 1, Guid.NewGuid(), 1, 600);

    /// <summary>每 7 分鐘一筆，含運轉、停止、過載、通訊中斷與超過有效期限的空檔。</summary>
    private static IEnumerable<PointSample> Samples(ReliabilityBinding binding, TimeSpan length)
    {
        int index = 0;
        for (DateTime time = Start; time < Start + length; time = time.AddMinutes(7), index++)
        {
            if (index % 50 is 20 or 21 or 22)
            {
                continue;
            }
            bool lost = index % 37 == 5;
            yield return new(binding.OperatingPointId!.Value, time, lost ? null : index % 11 < 7 ? 1 : 0,
                lost ? "communicationLost" : "good");
            yield return new(binding.FaultPointId!.Value, time.AddSeconds(13), index % 29 == 3 ? 1 : 0, "good");
        }
    }

    private static IEnumerable<PointSample> Between(PointSample[] samples, Guid? point, DateTime from, DateTime to) =>
        samples.Where(sample => sample.PointId == point && sample.SampledAt >= from && sample.SampledAt < to);

    private ReliabilityTotals.LoadSamples Load(PointSample[] samples) => (binding, from, to, _) =>
    {
        reads.Add((from, to));
        return Task.FromResult<IReadOnlyList<PointSample>>([.. samples.Where(sample =>
            sample.SampledAt >= from && sample.SampledAt < to)]);
    };
}
