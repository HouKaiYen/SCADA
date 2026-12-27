using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.EquipmentControl.ValueEncoding;

namespace Scada.Server.Tests.EquipmentControl;

public sealed class ControlEncoderTests
{
    private static readonly Guid Low = Guid.NewGuid();
    private static readonly Guid High = Guid.NewGuid();
    private static readonly Dictionary<Guid, double> NoScales = [];

    private static ControlPlan? Encode(PointDecodingRule rule, double value, Dictionary<Guid, double>? scales = null) =>
        ControlEncoder.Encode(rule, value, scales ?? NoScales);

    [Fact]
    public void DirectBitWritesACoilAndInvertWritesTheOppositeLevel()
    {
        PointDecodingRule direct = new(PointDecodingMode.Direct, [Low]);
        Assert.Equal(new ControlPlan(ControlWriteKind.Coil, [1]), Encode(direct, 1));
        Assert.Equal(new ControlPlan(ControlWriteKind.Coil, [0]), Encode(direct, 0));
        PointDecodingRule inverted = direct with { Invert = true };
        Assert.Equal(new ControlPlan(ControlWriteKind.Coil, [0]), Encode(inverted, 1));
        Assert.Equal(new ControlPlan(ControlWriteKind.Coil, [1]), Encode(inverted, 0));
        Assert.Null(Encode(direct, 2));
        Assert.Null(Encode(direct, double.NaN));
    }

    [Fact]
    public void NumbersAreScaledBackAndRoundedToTheRawRegister()
    {
        // 工程值 = 原始值 × 倍率：22.5 ÷ 0.1 = 225
        PointDecodingRule scaled = new(PointDecodingMode.Registers, [Low], Format: RegisterFormat.UInt16, Multiplier: 0.1);
        Assert.Equal(new ControlPlan(ControlWriteKind.Registers, [225]), Encode(scaled, 22.5));
        Assert.Equal(new ControlPlan(ControlWriteKind.Registers, [225]), Encode(scaled, 22.54));
        // 小數位：原始值 × 10^(-小數位)
        PointDecodingRule places = new(PointDecodingMode.Registers, [Low], Format: RegisterFormat.UInt16, DecimalPlaces: 2);
        Assert.Equal(new ControlPlan(ControlWriteKind.Registers, [1850]), Encode(places, 18.5));
        Assert.True(Encode(places, 700) is null, "70000 超出 16 位元");
        Assert.True(Encode(places, -1) is null, "無號型別不可為負");
        Assert.True(Encode(scaled with { Multiplier = 0 }, 1) is null, "倍率為 0 無法換算");
    }

    [Fact]
    public void SignedFormatsUseTwosComplement()
    {
        PointDecodingRule signed = new(PointDecodingMode.Registers, [Low], Format: RegisterFormat.Int16);
        Assert.Equal(new ControlPlan(ControlWriteKind.Registers, [0xFFFB]), Encode(signed, -5));
        Assert.Null(Encode(signed, 40000));
        PointDecodingRule wide = new(PointDecodingMode.Registers, [Low, High], Format: RegisterFormat.Int32);
        Assert.Equal(new ControlPlan(ControlWriteKind.Registers, [0xFFFF, 0xFFFE]), Encode(wide, -2));
    }

    [Fact]
    public void Float32WritesTwoRegistersInTheConfiguredWordOrder()
    {
        // 18.5 = 0x41940000
        PointDecodingRule highFirst = new(PointDecodingMode.Registers, [Low, High], Format: RegisterFormat.Float32);
        Assert.Equal(new ControlPlan(ControlWriteKind.Registers, [0x4194, 0x0000]), Encode(highFirst, 18.5));
        PointDecodingRule lowFirst = highFirst with { LowWordFirst = true };
        Assert.Equal(new ControlPlan(ControlWriteKind.Registers, [0x0000, 0x4194]), Encode(lowFirst, 18.5));
        PointDecodingRule swapped = highFirst with { SwapBytes = true };
        Assert.Equal(new ControlPlan(ControlWriteKind.Registers, [0x9441, 0x0000]), Encode(swapped, 18.5));
    }

    [Fact]
    public void EncodingIsTheInverseOfDecoding()
    {
        Guid a = Guid.NewGuid(), b = Guid.NewGuid();
        PointDecodingRule rule = new(PointDecodingMode.Registers, [a, b], Format: RegisterFormat.UInt32, LowWordFirst: true,
            SwapBytes: true, DecimalPlaces: 1, Multiplier: 2);
        ControlPlan plan = Encode(rule, 12345.6)!;
        Dictionary<Guid, PointSample> samples = new()
        {
            [a] = new PointSample(a, DateTime.UnixEpoch, plan.Words[0], "good"),
            [b] = new PointSample(b, DateTime.UnixEpoch, plan.Words[1], "good")
        };
        Assert.Equal(12345.6, PointDecoder.Evaluate(rule, (IReadOnlyDictionary<Guid, Modules.Acquisition.PointSample>)samples).Value!.Value, 6);
    }

    [Fact]
    public void BcdWritesDecimalDigitsAndRejectsUnrepresentableValues()
    {
        PointDecodingRule bcd = new(PointDecodingMode.Registers, [Low, High], Format: RegisterFormat.Bcd32);
        Assert.Equal(new ControlPlan(ControlWriteKind.Registers, [0x1234, 0x5678]), Encode(bcd, 12345678));
        Assert.True(Encode(bcd, 123456789) is null, "超過 8 位數");
        Assert.Null(Encode(bcd, -1));
        Assert.Equal(new ControlPlan(ControlWriteKind.Registers, [0x0042]),
            Encode(new PointDecodingRule(PointDecodingMode.Registers, [Low], Format: RegisterFormat.Bcd16), 42));
    }

    [Fact]
    public void RawValueEqualToTheInvalidValueIsNeverWritten()
    {
        PointDecodingRule rule = new(PointDecodingMode.Registers, [Low], Format: RegisterFormat.UInt16, InvalidRaw: 0xFFFF);
        Assert.Null(Encode(rule, 65535));
        Assert.Equal(new ControlPlan(ControlWriteKind.Registers, [65534]), Encode(rule, 65534));
    }

    [Fact]
    public void ScalesCanComeFromOtherAddressesIncludingPowersOfTen()
    {
        Guid unit = Guid.NewGuid(), places = Guid.NewGuid();
        PointDecodingRule power = new(PointDecodingMode.Registers, [Low], Format: RegisterFormat.UInt16,
            MultiplierSource: unit, MultiplierIsPower: true);
        Assert.Equal(new ControlPlan(ControlWriteKind.Registers, [7]), Encode(power, 7000, new() { [unit] = 3 }));
        Assert.True(Encode(power, 7000) is null, "倍率來源沒有讀值");
        PointDecodingRule dynamicPlaces = new(PointDecodingMode.Registers, [Low], Format: RegisterFormat.UInt16,
            DecimalPlacesSource: places);
        Assert.Equal(new ControlPlan(ControlWriteKind.Registers, [185]), Encode(dynamicPlaces, 18.5, new() { [places] = 1 }));
    }

    [Fact]
    public void RegisterBitAndBitFieldWriteOnlyTheirOwnBits()
    {
        PointDecodingRule bit = new(PointDecodingMode.RegisterBit, [Low], Bit: 3);
        Assert.Equal(new ControlPlan(ControlWriteKind.MaskedRegister, [0x0008], Mask: 0x0008), Encode(bit, 1));
        Assert.Equal(new ControlPlan(ControlWriteKind.MaskedRegister, [0x0000], Mask: 0x0008), Encode(bit, 0));
        Assert.Equal(new ControlPlan(ControlWriteKind.MaskedRegister, [0x0000], Mask: 0x0008), Encode(bit with { Invert = true }, 1));

        PointDecodingRule field = new(PointDecodingMode.BitField, [Low], Bit: 2, BitCount: 3);
        Assert.Equal(new ControlPlan(ControlWriteKind.MaskedRegister, [0x0014], Mask: 0x001C), Encode(field, 5));
        Assert.True(Encode(field, 8) is null, "超出 3 個位元");
        Assert.Null(Encode(field, 1.5));
        PointDecodingRule coded = field with { Codes = new Dictionary<long, double> { [5] = 5, [0] = 0 } };
        Assert.Equal(new ControlPlan(ControlWriteKind.MaskedRegister, [0x0014], Mask: 0x001C), Encode(coded, 5));
        Assert.True(Encode(coded, 3) is null, "不在代碼對照內");
    }

    [Fact]
    public void CodeMapWritesTheCodeAndRejectsUnknownCodes()
    {
        PointDecodingRule map = new(PointDecodingMode.CodeMap, [Low],
            Codes: new Dictionary<long, double> { [0] = 0, [255] = 255 });
        Assert.Equal(new ControlPlan(ControlWriteKind.Registers, [255]), Encode(map, 255));
        Assert.Null(Encode(map, 1));
        Assert.Null(Encode(map with { Codes = new Dictionary<long, double> { [70000] = 70000 } }, 70000));
    }

    [Fact]
    public void ReadOnlyModesCannotBeWritten()
    {
        Assert.Null(Encode(new PointDecodingRule(PointDecodingMode.BitCombo, [Low, High],
            Codes: new Dictionary<long, double> { [1] = 1 }), 1));
        Assert.Null(Encode(new PointDecodingRule(PointDecodingMode.DiscreteInputs, [Low, High], DiscreteValues: [0, 1]), 1));
    }
}
