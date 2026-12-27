using Scada.Server.Modules.Acquisition.History;
using Scada.Server.Modules.Acquisition.Sampling;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Points;

namespace Scada.Server.Tests.Acquisition;

public sealed class SampleLedgerTests
{
    private static readonly DateTime Start = new(2026, 12, 27, 8, 0, 0, DateTimeKind.Utc);
    private readonly Guid state = Guid.NewGuid();
    private readonly Guid measurement = Guid.NewGuid();
    private readonly SampleLedger ledger = new();

    [Fact]
    public void EveryStateChangeIsStored()
    {
        Load();
        ledger.Set(state, 0, "good", At(0));
        ledger.Set(state, 1, "good", At(0.2));
        ledger.Set(state, 1, "good", At(0.3));
        ledger.Set(state, 0, "good", At(0.4));

        Assert.Equal([0d, 1d, 0d], ledger.TakeUnsaved().Added.Select(sample => sample.Value!.Value));
    }

    [Fact]
    public void MeasurementShowsTheNewestValueButIsStoredOncePerSecond()
    {
        Load(new HistorySampling(TimeSpan.MaxValue, 0, EveryChange: true));
        ledger.Set(measurement, 25.1, "good", At(0.1));
        ledger.Set(measurement, 25.2, "good", At(0.2));
        ledger.Set(measurement, 25.3, "good", At(0.3));

        Assert.Equal(25.3, ledger.Latest[measurement].Value);
        Assert.Equal(25.3, ledger.TakeChanged()[^1].Value);
        Assert.Empty(ledger.TakeUnsaved().Added);

        ledger.RecordMeasurements(At(1));
        PointSample stored = Assert.Single(ledger.TakeUnsaved().Added);
        Assert.Equal((25.3, false), (stored.Value, stored.CurrentOnly));
    }

    [Fact]
    public void MeterIsStoredEveryPeriodWhileItIsBeingRead()
    {
        Load(new HistorySampling(TimeSpan.FromSeconds(60), 0));
        List<DateTime> stored = [];
        for (int second = 0; second <= 180; second++)
        {
            ledger.Set(measurement, 7, "good", At(second));
            ledger.RecordMeasurements(At(second));
            stored.AddRange(ledger.TakeUnsaved().Added.Select(sample => sample.SampledAt));
        }

        Assert.Equal([At(0), At(60), At(120), At(180)], stored);

        // 沒有新的讀取時不以舊讀值補記
        ledger.RecordMeasurements(At(300));
        Assert.Empty(ledger.TakeUnsaved().Added);
    }

    [Fact]
    public void ReplacedCurrentValuesAreRemovedAndTheLastGoodOneIsKept()
    {
        Load();
        Store(25, 0);
        Store(26, 1);
        SampleBatch second = Store(27, 2);
        Assert.Equal(26, Assert.Single(second.Superseded).Value);

        ledger.Set(measurement, null, "communicationLost", At(3));
        ledger.RecordMeasurements(At(3));
        SampleBatch lost = ledger.TakeUnsaved();
        Assert.Equal(27, Assert.Single(lost.Promoted).Value);
        Assert.False(Assert.Single(lost.Added).CurrentOnly);
    }

    [Fact]
    public void FailedSaveKeepsOnlyTheNewestReadingOfEachPoint()
    {
        Load();
        ledger.Set(state, 0, "good", At(0));
        ledger.TakeUnsaved();
        ledger.Set(state, 1, "good", At(1));
        ledger.TakeUnsaved();
        ledger.Set(state, 0, "good", At(2));
        ledger.Set(state, 1, "good", At(3));
        ledger.RestoreUnsaved();

        PointSample stored = Assert.Single(ledger.TakeUnsaved().Added);
        Assert.Equal((1d, At(3)), (stored.Value, stored.SampledAt));
    }

    [Fact]
    public void ReloadingDoesNotReturnToAnOlderStoredReading()
    {
        Load();
        ledger.Set(state, 0, "good", At(0));
        PointSample old = Assert.Single(ledger.TakeUnsaved().Added);
        ledger.Set(state, 1, "good", At(1));
        ledger.Set(measurement, 25, "good", At(1));

        Load(null, old);
        Assert.Equal(1, ledger.Latest[state].Value);
        Assert.Equal(25, ledger.Latest[measurement].Value);
        Assert.Equal(1, Assert.Single(ledger.TakeUnsaved().Added).Value);
    }

    [Fact]
    public void DeletedPointsAreNotSaved()
    {
        Load();
        ledger.Set(state, 1, "good", At(0));
        ledger.Load(new SampleRules([measurement], new HashSet<Guid> { measurement }, new HashSet<Guid>(),
            new Dictionary<Guid, TimeSpan>()), [], new Dictionary<Guid, PointHistory>());

        Assert.Empty(ledger.TakeUnsaved().Added);
        Assert.False(ledger.Latest.ContainsKey(state));
    }

    [Fact]
    public void HeartbeatIsStoredAgainWhenTheStateDoesNotChange()
    {
        ledger.Load(new SampleRules([state], new HashSet<Guid>(), new HashSet<Guid>(),
            new Dictionary<Guid, TimeSpan> { [state] = TimeSpan.FromSeconds(10) }), [], new Dictionary<Guid, PointHistory>());
        foreach (double second in new[] { 0, 5, 9.9, 10, 15, 20 })
        {
            ledger.Set(state, 1, "good", At(second));
        }

        Assert.Equal([At(0), At(10), At(20)], ledger.TakeUnsaved().Added.Select(sample => sample.SampledAt));
    }

    private SampleBatch Store(double value, double second)
    {
        ledger.Set(measurement, value, "good", At(second));
        ledger.RecordMeasurements(At(second));
        return ledger.TakeUnsaved();
    }

    private void Load(HistorySampling? history = null, params PointSample[] stored) =>
        ledger.Load(
            new SampleRules([state, measurement], new HashSet<Guid> { measurement }, new HashSet<Guid>(),
                new Dictionary<Guid, TimeSpan>()),
            stored,
            history is null ? new Dictionary<Guid, PointHistory>()
                : new Dictionary<Guid, PointHistory> { [measurement] = new(history, null) });

    private static DateTime At(double second) => Start.AddSeconds(second);
}
