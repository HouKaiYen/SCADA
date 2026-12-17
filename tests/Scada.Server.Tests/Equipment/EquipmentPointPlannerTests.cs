using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Equipment;
using static Scada.Server.Modules.Equipment.EquipmentPointPlanner;

namespace Scada.Server.Tests.Equipment;

public sealed class EquipmentPointPlannerTests
{
    private static readonly Guid Module = Guid.NewGuid();
    private static readonly Address Coil = new(Guid.NewGuid(), Module, "coil", 0);
    private static readonly Address Word = new(Guid.NewGuid(), Module, "holdingRegister", 10);
    private static readonly Address High = new(Guid.NewGuid(), Module, "holdingRegister", 11);
    private static readonly Address Lonely = new(Guid.NewGuid(), Module, "holdingRegister", 30);
    private static readonly Address[] Addresses = [Coil, Word, High, Lonely];

    private static Address? Find(Guid device, string area, int number) =>
        Addresses.FirstOrDefault(item => item.DeviceId == device && item.Area == area && item.Number == number);

    private static Resolution Resolve(Address start, DecodeInput decode, params StateInput[] states) =>
        ResolveRule(start, decode, states, Find);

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
    public void CodeMapCodesComeFromStates()
    {
        Resolution codes = Resolve(Word, new DecodeInput("codeMap"), new StateInput(0, "關"), new StateInput(255, "開"));
        Assert.Equal(new Dictionary<long, double> { [0] = 0, [255] = 255 }, codes.Rule!.Codes);
        Assert.Equal("invalidDecoding", Assert.Single(Resolve(Word, new DecodeInput("codeMap")).Problems).Code);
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
