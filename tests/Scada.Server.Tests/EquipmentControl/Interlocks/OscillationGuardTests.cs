using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;

namespace Scada.Server.Tests.EquipmentControl.Interlocks;

public sealed class OscillationGuardTests
{
    private static readonly DateTimeOffset Start = new(2026, 1, 6, 10, 0, 0, TimeSpan.Zero);

    [Fact]
    public void TheEleventhExecutionWithinOneMinuteIsRefused()
    {
        OscillationGuard guard = new();

        Assert.All(Enumerable.Range(0, 10), second => Assert.True(guard.TryRecord(Start.AddSeconds(second))));
        Assert.False(guard.TryRecord(Start.AddSeconds(59)));
    }

    [Fact]
    public void ExecutionsOlderThanOneMinuteNoLongerCount()
    {
        OscillationGuard guard = new();
        foreach (int second in Enumerable.Range(0, 10))
        {
            guard.TryRecord(Start.AddSeconds(second));
        }

        Assert.True(guard.TryRecord(Start.AddSeconds(60)));
        Assert.False(guard.TryRecord(Start.AddSeconds(60.5)));
        Assert.True(guard.TryRecord(Start.AddSeconds(61)));
    }
}
