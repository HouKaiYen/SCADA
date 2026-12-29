using Scada.Server.Modules.Sampling.Acquisition;
using Scada.Server.Modules.Sampling;
using Scada.Server.Modules.Points;

namespace Scada.Server.Tests.Points;

public sealed class CurrentReadingsTests
{
    private static readonly DateTime At = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
    private static readonly Guid First = Guid.NewGuid();
    private static readonly Guid Second = Guid.NewGuid();

    [Fact]
    public void OnlyRequestedPointsThatHaveReadingsAreReturned()
    {
        CurrentReadings readings = new();
        readings.Replace([Sample(First, 1), Sample(Second, 2)]);

        IReadOnlyDictionary<Guid, PointSample> found = readings.Of([First, Guid.NewGuid()]);

        Assert.Equal([First], found.Keys);
        Assert.Equal(1, found[First].Value);
    }

    [Fact]
    public void ReplaceForgetsPointsThatNoLongerHaveReadings()
    {
        CurrentReadings readings = new();
        readings.Replace([Sample(First, 1), Sample(Second, 2)]);

        readings.Replace([Sample(Second, 3)]);

        Assert.Null(readings.Find(First));
        Assert.Equal(3, readings.Find(Second)?.Value);
    }

    [Fact]
    public async Task ReadersNeverSeeOnlyPartOfARound()
    {
        CurrentReadings readings = new();
        readings.Replace([Sample(First, 0), Sample(Second, 0)]);
        Task writer = Task.Run(() =>
        {
            for (int round = 1; round <= 20_000; round++)
            {
                readings.Apply([Sample(First, round), Sample(Second, round)]);
            }
        });

        while (!writer.IsCompleted)
        {
            IReadOnlyDictionary<Guid, PointSample> seen = readings.Of([First, Second]);
            Assert.Equal(seen[First].Value, seen[Second].Value);
        }

        await writer;
    }

    [Fact]
    public async Task WaitingForARoundEndsWhenTheRoundCompletes()
    {
        SamplingProgress progress = new();
        Task next = progress.NextRound;
        Assert.False(next.IsCompleted);

        progress.Completed(new(At, new HashSet<Guid>()));

        await next.WaitAsync(TimeSpan.FromSeconds(5));
        Assert.Equal(At, progress.LastRound?.StartedAt);
        Assert.False(progress.NextRound.IsCompleted);
    }

    [Fact]
    public void StoppedSamplingHasNoUsableRoundButRemembersUntilWhenReadingsWereSaved()
    {
        SamplingProgress progress = new();
        progress.Completed(new(At, new HashSet<Guid>()));
        progress.Saved(At);

        progress.Stopped();

        Assert.Null(progress.LastRound);
        Assert.Equal(At, progress.LastSaved);
    }

    private static PointSample Sample(Guid point, double value) => new(point, At.AddSeconds(value), value, "good");
}
