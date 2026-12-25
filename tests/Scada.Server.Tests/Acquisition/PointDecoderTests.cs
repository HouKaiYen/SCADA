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

    [Fact]
    public void PointsOnADisabledSourceAreDisabledWithoutAValue()
    {
        // 規格 communication-status：停用範圍內的點位品質為已停用；另一個來源同時斷線時仍以停用為準
        Guid disabled = Guid.NewGuid(), lost = Guid.NewGuid();
        Dictionary<Guid, PointSample> samples = new()
        {
            [disabled] = new PointSample(disabled, DateTime.UnixEpoch, null, "disabled"),
            [lost] = new PointSample(lost, DateTime.UnixEpoch, null, "communicationLost")
        };
        PointDecodingRule bit = new(PointDecodingMode.RegisterBit, [disabled], Bit: 0, Invert: true);
        PointDecodingRule meter = new(PointDecodingMode.Registers, [lost, disabled], Format: RegisterFormat.UInt32);
        DecodedReading expected = new(null, "disabled");
        Assert.Equal(expected, PointDecoder.Evaluate(bit, samples));
        Assert.Equal(expected, PointDecoder.Evaluate(meter, samples));
    }

    [Fact]
    public void InvertedRegisterBitStaysIndeterminateWhenSourceQualityIsBad()
    {
        Guid word = Guid.NewGuid();
        PointDecodingRule bit = new(PointDecodingMode.RegisterBit, [word], Bit: 5, Invert: true);
        DecodedReading unknown = new(null, PointDecoder.Indeterminate);
        foreach (string quality in new[] { "communicationLost", "indeterminate" })
        {
            Dictionary<Guid, PointSample> samples = new() { [word] = new PointSample(word, DateTime.UnixEpoch, null, quality) };
            Assert.Equal(unknown, PointDecoder.Evaluate(bit, samples));
        }

        // 品質不良但仍帶數值時，一樣不可拿來反向
        Assert.Equal(unknown, PointDecoder.Evaluate(bit,
            new Dictionary<Guid, PointSample> { [word] = new PointSample(word, DateTime.UnixEpoch, 0, "communicationLost") }));
    }

    [Fact]
    public void BitComboIsIndeterminateWhenAnySourceQualityIsBadOrMissing()
    {
        Guid first = Guid.NewGuid(), second = Guid.NewGuid();
        PointDecodingRule pair = new(PointDecodingMode.BitCombo, [first, second],
            Codes: new Dictionary<long, double> { [0] = 0, [1] = 1, [2] = 2, [3] = 3 });
        DecodedReading unknown = new(null, PointDecoder.Indeterminate);
        foreach (Guid bad in new[] { first, second })
        {
            foreach (string quality in new[] { "communicationLost", "indeterminate" })
            {
                Dictionary<Guid, PointSample> samples = new() { [first] = Sample(first, 1), [second] = Sample(second, 0) };
                samples[bad] = new PointSample(bad, DateTime.UnixEpoch, null, quality);
                Assert.Equal(unknown, PointDecoder.Evaluate(pair, samples));
                samples[bad] = new PointSample(bad, DateTime.UnixEpoch, 1, quality);
                Assert.Equal(unknown, PointDecoder.Evaluate(pair, samples));
                samples.Remove(bad);
                Assert.Equal(unknown, PointDecoder.Evaluate(pair, samples));
            }
        }
    }

    [Fact]
    public void BitFieldTakesBitsFromOneRegisterAsNumberOrCode()
    {
        Guid word = Guid.NewGuid();
        // 0xB4 = 1011 0100，位元 2 起的 3 個位元是 101 = 5
        Dictionary<Guid, PointSample> samples = new() { [word] = Sample(word, 0xB4) };
        PointDecodingRule number = new(PointDecodingMode.BitField, [word], Bit: 2, BitCount: 3);
        Assert.Equal(new DecodedReading(5, "good"), PointDecoder.Evaluate(number, samples));
        PointDecodingRule coded = number with { Codes = new Dictionary<long, double> { [5] = 99 } };
        Assert.Equal(new DecodedReading(99, "good"), PointDecoder.Evaluate(coded, samples));
        PointDecodingRule unmapped = number with { Codes = new Dictionary<long, double> { [1] = 7 } };
        Assert.Equal(new DecodedReading(null, PointDecoder.Indeterminate), PointDecoder.Evaluate(unmapped, samples));
        samples[word] = Sample(word, 0xFFFF);
        Assert.Equal(new DecodedReading(15, "good"),
            PointDecoder.Evaluate(new PointDecodingRule(PointDecodingMode.BitField, [word], Bit: 12, BitCount: 4), samples));

        Assert.False((number with { Bit = 14 }).IsValid(), "起始位元加位元數超過 16");
        Assert.False((number with { BitCount = 0 }).IsValid(), "位元數至少 1");
        Assert.False((number with { BitCount = null }).IsValid(), "位元欄位需要位元數");
        Assert.False((number with { Sources = [word, Guid.NewGuid()] }).IsValid(), "位元欄位只取一個暫存器");
    }

    [Fact]
    public void BitComboReadsSeveralBitsAsOneCombinationAndRejectsUndefinedOnes()
    {
        Guid first = Guid.NewGuid(), second = Guid.NewGuid(), third = Guid.NewGuid(), fourth = Guid.NewGuid();
        Dictionary<Guid, PointSample> samples = new()
        {
            [first] = Sample(first, 1),
            [second] = Sample(second, 0),
            [third] = Sample(third, 1),
            [fourth] = Sample(fourth, 1)
        };
        // 第一個位元為最高位：(1,0) = 0b10 = 2
        PointDecodingRule pair = new(PointDecodingMode.BitCombo, [first, second],
            Codes: new Dictionary<long, double> { [2] = 7, [1] = 8 });
        Assert.Equal(new DecodedReading(7, "good"), PointDecoder.Evaluate(pair, samples));
        samples[second] = Sample(second, 1);
        Assert.Equal(new DecodedReading(null, PointDecoder.Indeterminate), PointDecoder.Evaluate(pair, samples));
        samples[second] = Sample(second, 2);
        Assert.Equal(new DecodedReading(null, PointDecoder.Indeterminate), PointDecoder.Evaluate(pair, samples));

        samples[second] = Sample(second, 0);
        PointDecodingRule four = new(PointDecodingMode.BitCombo, [first, second, third, fourth],
            Codes: new Dictionary<long, double> { [0b1011] = 3 });
        Assert.Equal(new DecodedReading(3, "good"), PointDecoder.Evaluate(four, samples));

        Assert.False((pair with { Sources = [first] }).IsValid(), "至少 2 個位元");
        Assert.False((pair with { Sources = [.. Enumerable.Range(0, 9).Select(_ => Guid.NewGuid())] }).IsValid(), "最多 8 個位元");
        Assert.False((pair with { Codes = null }).IsValid(), "需要組合對照");
    }

    [Fact]
    public void UndefinedCombinationReportsRawBitsOnlyWhenEverySourceIsGood()
    {
        Guid[] floors = [Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid()];
        PointDecodingRule rule = new(PointDecodingMode.BitCombo, floors,
            Codes: new Dictionary<long, double> { [0b1000] = 8, [0b0100] = 4, [0b0010] = 2, [0b0001] = 1 });
        Dictionary<Guid, PointSample> samples = floors.ToDictionary(id => id, id => Sample(id, 0));
        samples[floors[1]] = Sample(floors[1], 1);
        samples[floors[2]] = Sample(floors[2], 1);
        Assert.Equal("0110", PointDecoder.UndefinedCombination(rule, samples));

        samples[floors[1]] = Sample(floors[1], 0);
        Assert.Null(PointDecoder.UndefinedCombination(rule, samples)); // 有定義的組合
        samples[floors[1]] = Sample(floors[1], 1);

        // 來源品質不良、缺少讀值或不是位元值時是「無法讀取」，不是未定義組合
        foreach (string quality in new[] { "communicationLost", "indeterminate" })
        {
            Dictionary<Guid, PointSample> bad = new(samples) { [floors[3]] = new(floors[3], DateTime.UnixEpoch, null, quality) };
            Assert.Null(PointDecoder.UndefinedCombination(rule, bad));
        }
        Assert.Null(PointDecoder.UndefinedCombination(rule,
            new Dictionary<Guid, PointSample>(samples) { [floors[3]] = Sample(floors[3], 2) }));
        Assert.Null(PointDecoder.UndefinedCombination(rule,
            samples.Where(item => item.Key != floors[0]).ToDictionary()));
        Assert.Null(PointDecoder.UndefinedCombination(
            new PointDecodingRule(PointDecodingMode.CodeMap, [floors[1]], Codes: new Dictionary<long, double>()), samples));
    }

    [Fact]
    public void BcdRegistersDecodeDigitsAndRejectNonDecimalNibbles()
    {
        Guid low = Guid.NewGuid(), high = Guid.NewGuid();
        Dictionary<Guid, PointSample> samples = new() { [low] = Sample(low, 0x1234) };
        PointDecodingRule bcd16 = new(PointDecodingMode.Registers, [low], Format: RegisterFormat.Bcd16);
        Assert.Equal(new DecodedReading(1234, "good"), PointDecoder.Evaluate(bcd16, samples));
        samples[low] = Sample(low, 0x12AB);
        Assert.Equal(new DecodedReading(null, PointDecoder.Indeterminate), PointDecoder.Evaluate(bcd16, samples));

        samples[low] = Sample(low, 0x5678);
        samples[high] = Sample(high, 0x1234);
        PointDecodingRule bcd32 = new(PointDecodingMode.Registers, [low, high], Format: RegisterFormat.Bcd32,
            LowWordFirst: true, DecimalPlaces: 2);
        DecodedReading reading = PointDecoder.Evaluate(bcd32, samples);
        Assert.True(reading.Value is double value && Math.Abs(value - 123456.78) < 1e-9, "BCD32 低字組在前並套用小數位");
        Assert.False((bcd32 with { Sources = [low] }).IsValid(), "BCD32 需要兩個暫存器");
    }

    [Fact]
    public void InvalidRawValueMakesRegistersIndeterminateBeforeAnyConversion()
    {
        Guid word = Guid.NewGuid();
        Dictionary<Guid, PointSample> samples = new() { [word] = Sample(word, 0xFFFF) };
        PointDecodingRule unsigned = new(PointDecodingMode.Registers, [word], Format: RegisterFormat.UInt16,
            InvalidRaw: 0xFFFF);
        Assert.Equal(new DecodedReading(null, PointDecoder.Indeterminate), PointDecoder.Evaluate(unsigned, samples));
        // 有號型別也是比對原始位元（全 FF），不是轉成 -1 之後
        PointDecodingRule signed = unsigned with { Format = RegisterFormat.Int16 };
        Assert.Equal(new DecodedReading(null, PointDecoder.Indeterminate), PointDecoder.Evaluate(signed, samples));
        samples[word] = Sample(word, 0xFFFE);
        Assert.Equal(new DecodedReading(65534, "good"), PointDecoder.Evaluate(unsigned, samples));
        Assert.False((unsigned with { InvalidRaw = -1 }).IsValid(), "無效值不可為負");
    }

    [Fact]
    public void MultiplierSourceCanBeAPowerOfTen()
    {
        Guid value = Guid.NewGuid(), unit = Guid.NewGuid();
        Dictionary<Guid, PointSample> samples = new() { [value] = Sample(value, 7), [unit] = Sample(unit, 3) };
        PointDecodingRule rule = new(PointDecodingMode.Registers, [value], Format: RegisterFormat.UInt16,
            MultiplierSource: unit, MultiplierIsPower: true);
        Assert.Equal(new DecodedReading(7000, "good"), PointDecoder.Evaluate(rule, samples));
        samples[unit] = Sample(unit, 2.5);
        Assert.Equal(new DecodedReading(null, PointDecoder.Indeterminate), PointDecoder.Evaluate(rule, samples));
        Assert.False((rule with { MultiplierSource = null }).IsValid(), "倍率取 10 的次方需要倍率來源");
    }

    private static PointSample Sample(Guid pointId, double value) => new(pointId, DateTime.UnixEpoch, value, "good");
}
