using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Acquisition.Decoding;

internal static class PointDecodingScenarios
{
    public static void Run()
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
        Expect(PointDecoder.Evaluate(fire, samples) == new DecodedReading(1, "good"), "Fire bit");
        Expect(PointDecoder.Evaluate(fault, samples) == new DecodedReading(0, "good"), "Fault bit");
        PointDecodingRule map = new(PointDecodingMode.CodeMap, [low], Codes: new Dictionary<long, double> { [33] = -4 });
        Expect(PointDecoder.Evaluate(map, samples) == new DecodedReading(-4, "good"), "Custom basement code");
        PointDecodingRule unknown = map with { Codes = new Dictionary<long, double> { [2] = 15 } };
        Expect(PointDecoder.Evaluate(unknown, samples) == new DecodedReading(null, PointDecoder.Indeterminate), "Unmapped code");

        PointDecodingRule meter = new(PointDecodingMode.Registers, [low, high], Format: RegisterFormat.UInt32,
            LowWordFirst: true, DecimalPlacesSource: places, MultiplierSource: multiplier);
        double? usage = PointDecoder.Evaluate(meter, samples).Value;
        Expect(usage is double number && Math.Abs(number - 327.845) < 1e-8, "Multi-register reading and dynamic scales");
        samples.Remove(places);
        Expect(PointDecoder.Evaluate(meter, samples) == new DecodedReading(null, PointDecoder.Indeterminate), "Missing scale source");
        samples[low] = Sample(low, 0x803f);
        samples[high] = Sample(high, 0);
        PointDecodingRule floatMeter = new(PointDecodingMode.Registers, [low, high], Format: RegisterFormat.Float32, SwapBytes: true);
        Expect(PointDecoder.Evaluate(floatMeter, samples) == new DecodedReading(1, "good"), "Float with swapped register bytes");
        samples[low] = Sample(low, 0xffff);
        PointDecodingRule signed = new(PointDecodingMode.Registers, [low], Format: RegisterFormat.Int16);
        Expect(PointDecoder.Evaluate(signed, samples) == new DecodedReading(-1, "good"), "Signed word");

        samples[low] = Sample(low, 0);
        samples[high] = Sample(high, 1);
        PointDecodingRule lift = new(PointDecodingMode.DiscreteInputs, [low, high], DiscreteValues: [-4, 20]);
        Expect(PointDecoder.Evaluate(lift, samples) == new DecodedReading(20, "good"), "One-hot DI floor");
        samples[low] = Sample(low, 1);
        Expect(PointDecoder.Evaluate(lift, samples) == new DecodedReading(null, PointDecoder.Indeterminate), "DI conflict");
        samples[low] = new PointSample(low, DateTime.UnixEpoch, null, "communicationLost");
        Expect(PointDecoder.Evaluate(lift, samples) == new DecodedReading(null, PointDecoder.Indeterminate), "Source outage");
        Console.WriteLine("PASS: point-management / fire bits, custom codes, meter registers and dynamic scales, elevator DI");
    }

    private static PointSample Sample(Guid pointId, double value) => new(pointId, DateTime.UnixEpoch, value, "good");

    private static void Expect(bool condition, string scenario)
    {
        if (!condition) throw new InvalidOperationException("Unexpected decoding for " + scenario);
    }
}
