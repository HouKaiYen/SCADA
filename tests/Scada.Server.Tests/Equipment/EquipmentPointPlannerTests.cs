using Scada.Server.Modules.Equipment.PointSettings;
using Scada.Server.Modules.Acquisition.Decoding;
using static Scada.Server.Modules.Equipment.PointSettings.EquipmentPointPlanner;

namespace Scada.Server.Tests.Equipment;

public sealed class EquipmentPointPlannerTests
{
    private static readonly Guid Module = Guid.NewGuid();
    private static readonly Address Coil = new(Guid.NewGuid(), Module, "coil", 0);
    private static readonly Address Word = new(Guid.NewGuid(), Module, "holdingRegister", 10);
    private static readonly Address High = new(Guid.NewGuid(), Module, "holdingRegister", 11);
    private static readonly Address Lonely = new(Guid.NewGuid(), Module, "holdingRegister", 30);
    private static readonly Address Coil2 = new(Guid.NewGuid(), Module, "coil", 1);
    private static readonly Address Coil3 = new(Guid.NewGuid(), Module, "coil", 2);
    private static readonly Address[] Addresses = [Coil, Coil2, Coil3, Word, High, Lonely];

    private static Address? Find(Guid device, string area, int number) =>
        Addresses.FirstOrDefault(item => item.DeviceId == device && item.Area == area && item.Number == number);

    private static Resolution Resolve(Address start, DecodeInput decode, params StateInput[] states) =>
        ResolveRule(start, decode, states, Find, id => Addresses.FirstOrDefault(item => item.Id == id));

    [Fact]
    public void NumberSpanningTwoRegistersUsesFollowingWordAndReportsMissingRegister()
    {
        Resolution float32 = Resolve(Word, new DecodeInput("registers", Format: "float32", LowWordFirst: true));
        Assert.Empty(float32.Problems);
        Assert.Equal([Word.Id, High.Id], float32.Rule!.Sources);
        Assert.Equal(RegisterFormat.Float32, float32.Rule.Format);

        Resolution missing = Resolve(Lonely, new DecodeInput("registers", Format: "float32"));
        Assert.Null(missing.Rule);
        Problem problem = Assert.Single(missing.Problems);
        Assert.Equal("missingRegister", problem.Code);
        Assert.Equal(new MissingRegister("holdingRegister", 31), problem.Detail);
    }

    [Fact]
    public void ModesMustMatchAddressArea()
    {
        Assert.Equal("addressArea", Assert.Single(Resolve(Coil, new DecodeInput("registerBit", Bit: 0)).Problems).Code);
        Assert.Equal("addressArea", Assert.Single(Resolve(Word, new DecodeInput("direct")).Problems).Code);
        Resolution direct = Resolve(Coil, new DecodeInput("direct", Invert: true));
        Assert.Equal((PointDecodingMode.Direct, true), (direct.Rule!.Mode, direct.Rule.Invert));
        Assert.Equal([Coil.Id], direct.Rule.Sources);
    }

    [Fact]
    public void BacnetObjectTypeDecidesTheDecoding()
    {
        Address binary = new(Guid.NewGuid(), Module, "binaryValue", 1);
        Address analog = new(Guid.NewGuid(), Module, "analogInput", 1);
        Address multi = new(Guid.NewGuid(), Module, "multiStateValue", 1);

        Assert.True(Resolve(binary, new DecodeInput("direct", Invert: true)).Rule!.Invert);
        PointDecodingRule number = Resolve(analog, new DecodeInput("analog", DecimalPlaces: 2)).Rule!;
        Assert.Equal((PointDecodingMode.Analog, 2), (number.Mode, number.DecimalPlaces));
        Assert.True(number.IsNumeric());
        Assert.Equal([1L, 2L], Resolve(multi, new DecodeInput("codeMap"), new StateInput(1, "冷氣"), new StateInput(2, "送風")).Rule!.Codes!.Keys);

        Assert.Equal("multiStateCode",
            Assert.Single(Resolve(multi, new DecodeInput("codeMap"), new StateInput(0, "停")).Problems).Code);
        Assert.Equal("invalidDecoding", Assert.Single(Resolve(analog, new DecodeInput("analog", DecimalPlaces: 7)).Problems).Code);
        foreach ((Address start, string mode) in new[] { (binary, "analog"), (analog, "direct"), (analog, "codeMap"), (Coil, "analog"), (Word, "analog") })
        {
            Assert.Equal("addressArea", Assert.Single(Resolve(start, new DecodeInput(mode)).Problems).Code);
        }
    }

    [Theory]
    [InlineData("coil", true)]
    [InlineData("inputRegister", false)]
    [InlineData("binaryInput", false)]
    [InlineData("analogInput", false)]
    [InlineData("multiStateInput", false)]
    [InlineData("binaryOutput", true)]
    [InlineData("analogValue", true)]
    [InlineData("multiStateValue", true)]
    public void OnlyOutputsAndValuesCanBeWritten(string area, bool writable) => Assert.Equal(writable, CanWrite(area));

    [Fact]
    public void CodeMapCodesComeFromStates()
    {
        Resolution codes = Resolve(Word, new DecodeInput("codeMap"), new StateInput(0, "關"), new StateInput(255, "開"));
        Assert.Equal(new Dictionary<long, double> { [0] = 0, [255] = 255 }, codes.Rule!.Codes);
        Assert.Equal("invalidDecoding", Assert.Single(Resolve(Word, new DecodeInput("codeMap")).Problems).Code);
    }

    [Fact]
    public void BitFieldTakesRegisterBitsAndOccupiesOnlyThoseBits()
    {
        Resolution field = Resolve(Word, new DecodeInput("bitField", Bit: 2, BitCount: 3),
            new StateInput(0, "停止"), new StateInput(5, "運轉"));
        Assert.Empty(field.Problems);
        Assert.Equal((PointDecodingMode.BitField, 2, 3), (field.Rule!.Mode, field.Rule.Bit, field.Rule.BitCount));
        Assert.Equal(new Dictionary<long, double> { [0] = 0, [5] = 5 }, field.Rule.Codes);
        Assert.Null(Resolve(Word, new DecodeInput("bitField", Bit: 2, BitCount: 3)).Rule!.Codes);
        Assert.Equal("addressArea", Assert.Single(Resolve(Coil, new DecodeInput("bitField", Bit: 0, BitCount: 2)).Problems).Code);
        Assert.Equal("invalidDecoding", Assert.Single(Resolve(Word, new DecodeInput("bitField", Bit: 15, BitCount: 3)).Problems).Code);

        Guid other = Guid.NewGuid(), clash = Guid.NewGuid(), whole = Guid.NewGuid();
        Planned[] planned =
        [
            new(Guid.NewGuid(), "迴路 1", field.Rule),
            new(other, "迴路 2", new PointDecodingRule(PointDecodingMode.BitField, [Word.Id], Bit: 5, BitCount: 2))
        ];
        Assert.Empty(FindConflicts(planned, []));
        Assert.Equal("conflict", Assert.Single(FindConflicts([.. planned,
            new(clash, "重疊", new PointDecodingRule(PointDecodingMode.RegisterBit, [Word.Id], Bit: 4))], [])).Code);
        Assert.Equal("conflict", Assert.Single(FindConflicts([.. planned,
            new(whole, "整個暫存器", new PointDecodingRule(PointDecodingMode.Registers, [Word.Id], Format: RegisterFormat.UInt16))], [])).Code);
    }

    [Fact]
    public void BitComboUsesStartAndAdditionalBitAddresses()
    {
        Resolution combo = Resolve(Coil, new DecodeInput("bitCombo", AdditionalAddressIds: [Coil2.Id, Coil3.Id]),
            new StateInput(0b100, "台電"), new StateInput(0b010, "發電機"));
        Assert.Empty(combo.Problems);
        Assert.Equal([Coil.Id, Coil2.Id, Coil3.Id], combo.Rule!.Sources);
        Assert.Equal(new Dictionary<long, double> { [4] = 4, [2] = 2 }, combo.Rule.Codes);
        Assert.Equal("invalidDecoding", Assert.Single(Resolve(Coil, new DecodeInput("bitCombo", AdditionalAddressIds: [Coil2.Id])).Problems).Code);
        Assert.Equal("unknownAddress", Assert.Single(Resolve(Coil, new DecodeInput("bitCombo", AdditionalAddressIds: [Guid.NewGuid()]),
            new StateInput(1, "x")).Problems).Code);
        Assert.Equal("addressArea", Assert.Single(Resolve(Coil, new DecodeInput("bitCombo", AdditionalAddressIds: [Word.Id]),
            new StateInput(1, "x")).Problems).Code);
        Assert.Equal("invalidDecoding", Assert.Single(Resolve(Word, new DecodeInput("codeMap", AdditionalAddressIds: [Coil2.Id]),
            new StateInput(1, "x")).Problems).Code);
        Assert.Equal("addressArea", Assert.Single(Resolve(Word, new DecodeInput("bitCombo", AdditionalAddressIds: [Coil2.Id]),
            new StateInput(1, "x")).Problems).Code);
    }

    [Fact]
    public void BcdInvalidRawAndPowerOfTenScaleAreCarriedIntoTheRule()
    {
        Guid unit = Guid.NewGuid();
        Resolution bcd = Resolve(Word, new DecodeInput("registers", Format: "bcd32", InvalidRaw: 0xFFFFFFFF, LowWordFirst: true,
            MultiplierSourceId: unit, MultiplierIsPower: true));
        Assert.Empty(bcd.Problems);
        Assert.Equal([Word.Id, High.Id], bcd.Rule!.Sources);
        Assert.Equal((RegisterFormat.Bcd32, 0xFFFFFFFFL, true), (bcd.Rule.Format, bcd.Rule.InvalidRaw, bcd.Rule.MultiplierIsPower));
        Assert.Equal("missingRegister", Assert.Single(Resolve(Lonely, new DecodeInput("registers", Format: "bcd32")).Problems).Code);
        Assert.Equal("invalidDecoding", Assert.Single(Resolve(Word, new DecodeInput("registers", Format: "bcd16", MultiplierIsPower: true)).Problems).Code);
    }

    [Fact]
    public void RegisterBitsCoexistButSameBitOrWholeRegisterConflicts()
    {
        Guid fire = Guid.NewGuid(), fault = Guid.NewGuid(), duplicate = Guid.NewGuid(), meter = Guid.NewGuid();
        Planned[] planned =
        [
            new(fire, "火警", new PointDecodingRule(PointDecodingMode.RegisterBit, [Word.Id], Bit: 0)),
            new(fault, "故障", new PointDecodingRule(PointDecodingMode.RegisterBit, [Word.Id], Bit: 1)),
        ];
        Assert.Empty(FindConflicts(planned, []));

        Problem conflict = Assert.Single(FindConflicts(
            [.. planned, new(duplicate, "重複", new PointDecodingRule(PointDecodingMode.RegisterBit, [Word.Id], Bit: 0))], []));
        Assert.Equal(("conflict", duplicate), (conflict.Code, conflict.PointId));
        Assert.Equal(fire, ((Holder)conflict.Detail!).PointId);

        Usage other = new(High.Id, null, meter, "電表", Guid.NewGuid(), "電表箱");
        Planned onFollowingWord = new(duplicate, "位元", new PointDecodingRule(PointDecodingMode.RegisterBit, [High.Id], Bit: 3));
        Problem taken = Assert.Single(FindConflicts([onFollowingWord], [other]));
        Assert.Equal(new Holder(meter, "電表", other.EquipmentId, "電表箱"), taken.Detail);
    }

    [Fact]
    public void ScaleSourcesDoNotOccupyAddresses()
    {
        Guid current = Guid.NewGuid(), voltage = Guid.NewGuid();
        Planned[] planned =
        [
            new(current, "電流", new PointDecodingRule(PointDecodingMode.Registers, [Word.Id], Format: RegisterFormat.UInt16,
                MultiplierSource: Lonely.Id)),
            new(voltage, "電壓", new PointDecodingRule(PointDecodingMode.Registers, [High.Id], Format: RegisterFormat.UInt16,
                MultiplierSource: Lonely.Id)),
        ];
        Assert.Empty(FindConflicts(planned, []));
    }
}
