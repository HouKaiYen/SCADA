using Scada.Server.Modules.Acquisition.Decoding;

namespace Scada.Server.Tests.Acquisition;

public sealed class SampleRetentionTests
{
    [Theory]
    [InlineData("Registers", false, true)]
    [InlineData("BitField", false, true)]
    [InlineData("BitField", true, false)]
    [InlineData("Direct", false, false)]
    [InlineData("RegisterBit", false, false)]
    [InlineData("CodeMap", true, false)]
    [InlineData("BitCombo", true, false)]
    [InlineData("DiscreteInputs", false, false)]
    public void OnlyNumericDecodingsAreMeasurements(string mode, bool coded, bool numeric)
    {
        PointDecodingRule rule = new(Enum.Parse<PointDecodingMode>(mode), [Guid.NewGuid()],
            Codes: coded ? new() { [1] = 1 } : null);

        Assert.Equal(numeric, rule.IsNumeric());
    }
}
