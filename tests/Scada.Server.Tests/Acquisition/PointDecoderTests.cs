using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Acquisition.Decoding;

namespace Scada.Server.Tests.Acquisition;

public sealed class PointDecoderTests
{
    [Fact]
    public void DecodesFireBitsCustomCodesMeterRegistersDynamicScalesAndElevatorInputs()
    {
        Guid low = Guid.NewGuid(), high = Guid.NewGuid(), places = Guid.NewGuid(), multiplier = Guid.NewGuid();
        Dictionary<Guid, PointSample> samples = new()
        {
            [low] = Sample(low, 0b100001),
            [high] = Sample(high, 1),
            [places] = Sample(places, 2),
            [multiplier] = Sample(multiplier, 0.5)
        };
        PointDecodingRule fire = new(PointDecodingMode.RegisterBit, [low], Bit: 5);
        PointDecodingRule fault = fire with { Bit = 4 };
        Assert.True(PointDecoder.Evaluate(fire, samples) == new DecodedReading(1, "good"), "Fire bit");
        Assert.True(PointDecoder.Evaluate(fault, samples) == new DecodedReading(0, "good"), "Fault bit");
        PointDecodingRule map = new(PointDecodingMode.CodeMap, [low], Codes: new Dictionary<long, double> { [33] = -4 });
        Assert.True(PointDecoder.Evaluate(map, samples) == new DecodedReading(-4, "good"), "Custom basement code");
        PointDecodingRule unknown = map with { Codes = new Dictionary<long, double> { [2] = 15 } };
        Assert.True(PointDecoder.Evaluate(unknown, samples) == new DecodedReading(null, PointDecoder.Indeterminate),
            "Unmapped code");

        PointDecodingRule meter = new(PointDecodingMode.Registers, [low, high], Format: RegisterFormat.UInt32,
            LowWordFirst: true, DecimalPlacesSource: places, MultiplierSource: multiplier);
        double? usage = PointDecoder.Evaluate(meter, samples).Value;
        Assert.True(usage is double number && Math.Abs(number - 327.845) < 1e-8,
            "Multi-register reading and dynamic scales");
        samples.Remove(places);
        Assert.True(PointDecoder.Evaluate(meter, samples) == new DecodedReading(null, PointDecoder.Indeterminate),
            "Missing scale source");
        samples[low] = Sample(low, 0x803f);
        samples[high] = Sample(high, 0);
        PointDecodingRule floatMeter = new(PointDecodingMode.Registers, [low, high], Format: RegisterFormat.Float32,
            SwapBytes: true);
        Assert.True(PointDecoder.Evaluate(floatMeter, samples) == new DecodedReading(1, "good"),
            "Float with swapped register bytes");
        samples[low] = Sample(low, 0xffff);
        PointDecodingRule signed = new(PointDecodingMode.Registers, [low], Format: RegisterFormat.Int16);
        Assert.True(PointDecoder.Evaluate(signed, samples) == new DecodedReading(-1, "good"), "Signed word");

        samples[low] = Sample(low, 0);
        samples[high] = Sample(high, 1);
        PointDecodingRule lift = new(PointDecodingMode.DiscreteInputs, [low, high], DiscreteValues: [-4, 20]);
        Assert.True(PointDecoder.Evaluate(lift, samples) == new DecodedReading(20, "good"), "One-hot DI floor");
        samples[low] = Sample(low, 1);
        Assert.True(PointDecoder.Evaluate(lift, samples) == new DecodedReading(null, PointDecoder.Indeterminate),
            "DI conflict");
        samples[low] = new PointSample(low, DateTime.UnixEpoch, null, "communicationLost");
        Assert.True(PointDecoder.Evaluate(lift, samples) == new DecodedReading(null, PointDecoder.Indeterminate),
            "Source outage");
    }

    [Fact]
    public void DirectBitPassesThroughAndInvertSwapsZeroAndOne()
    {
        Guid coil = Guid.NewGuid();
        Dictionary<Guid, PointSample> samples = new() { [coil] = Sample(coil, 1) };
        PointDecodingRule direct = new(PointDecodingMode.Direct, [coil]);
        PointDecodingRule inverted = direct with { Invert = true };
        Assert.True(direct.IsValid(), "Direct rule is valid");
        Assert.Equal(new DecodedReading(1, "good"), PointDecoder.Evaluate(direct, samples));
        Assert.Equal(new DecodedReading(0, "good"), PointDecoder.Evaluate(inverted, samples));
        samples[coil] = Sample(coil, 0);
        Assert.Equal(new DecodedReading(0, "good"), PointDecoder.Evaluate(direct, samples));
        Assert.Equal(new DecodedReading(1, "good"), PointDecoder.Evaluate(inverted, samples));
    }

    [Fact]
    public void RegisterBitInvertReadsOppositeLevel()
    {
        Guid word = Guid.NewGuid();
        Dictionary<Guid, PointSample> samples = new() { [word] = Sample(word, 0b100000) };
        PointDecodingRule bit = new(PointDecodingMode.RegisterBit, [word], Bit: 5, Invert: true);
        Assert.Equal(new DecodedReading(0, "good"), PointDecoder.Evaluate(bit, samples));
        Assert.Equal(new DecodedReading(1, "good"), PointDecoder.Evaluate(bit with { Bit = 4 }, samples));
    }

    [Fact]
    public void DirectAndInvertAreIndeterminateWhenSourceIsNotABitOrMissing()
    {
        Guid source = Guid.NewGuid();
        Dictionary<Guid, PointSample> samples = new() { [source] = Sample(source, 2) };
        PointDecodingRule direct = new(PointDecodingMode.Direct, [source], Invert: true);
        DecodedReading unknown = new(null, PointDecoder.Indeterminate);
        Assert.Equal(unknown, PointDecoder.Evaluate(direct, samples));
        samples[source] = new PointSample(source, DateTime.UnixEpoch, null, "communicationLost");
        Assert.Equal(unknown, PointDecoder.Evaluate(direct, samples));
        Assert.False((direct with { Sources = [source, Guid.NewGuid()] }).IsValid(), "Direct takes one source");
        Assert.False(new PointDecodingRule(PointDecodingMode.Registers, [source], Format: RegisterFormat.UInt16, Invert: true)
            .IsValid(), "Invert only applies to bits");
    }

    private static PointSample Sample(Guid pointId, double value) => new(pointId, DateTime.UnixEpoch, value, "good");
}
