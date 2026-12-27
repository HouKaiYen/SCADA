using Scada.Server.Modules.Equipment.PointSettings;
using Scada.Server.Modules.Acquisition.PointTable;

namespace Scada.Server.Tests.Acquisition;

public sealed class PointTableMappingTests
{
    private readonly List<string> problems = [];

    private static PointTableRow Row(params (string Column, string Text)[] cells) =>
        new(2, cells.ToDictionary(cell => cell.Column, cell => cell.Text));

    private static PointInput Existing(DecodeInput decode, AlarmInput? alarm = null) => new(Guid.NewGuid(), "點位", Guid.NewGuid(),
        decode, "fan", "停止", "運轉", "", Writable: true, Pulse: true, FeedbackTimeoutMs: 5000, Alarm: alarm);

    public static TheoryData<string> Kinds => ["direct", "registerBit", "registers", "analog", "bitCombo", "source"];

    [Theory]
    [MemberData(nameof(Kinds))]
    public void DownloadedSettingsImportBackUnchanged(string kind)
    {
        AlarmInput? alarm = kind switch
        {
            "registers" => new AlarmInput(true, "above", 30.5m, "過高", 1, true),
            "direct" => new AlarmInput(false, "on", null, "舊警報", 5),
            "bitCombo" => new AlarmInput(true, "code", null, "", 3),
            _ => null
        };
        PointInput point = Existing(kind switch
        {
            "registerBit" => new DecodeInput("registerBit", 3, Invert: true),
            "registers" => new DecodeInput("registers", Format: "float32", LowWordFirst: true, SwapBytes: true, DecimalPlaces: 1, Multiplier: 0.1),
            "bitCombo" => new DecodeInput("bitCombo", AdditionalAddressIds: [Guid.NewGuid()]),
            "source" => new DecodeInput("registers", Format: "uint16", DecimalPlacesSourceId: Guid.NewGuid()),
            _ => new DecodeInput(kind)
        }, alarm);

        PointInput read = PointTableMapping.Apply(new PointTableRow(2, PointTableMapping.Describe(point)), point, null, problems.Add);

        Assert.Empty(problems);
        Assert.Equal(point, read);
        Assert.Empty(PointTableMapping.Differences(point, read));
    }

    [Fact]
    public void BlankCellsKeepTheCurrentSettings()
    {
        PointInput point = Existing(new DecodeInput("registers", Format: "int16", DecimalPlaces: 1));

        PointInput read = PointTableMapping.Apply(Row(("點位名稱", "點位"), ("單位", "°C")), point, null, problems.Add);

        Assert.Empty(problems);
        Assert.Equal(point with { Unit = "°C" }, read);
        Assert.Equal(["單位"], PointTableMapping.Differences(point, read));
    }

    [Theory]
    [InlineData("holdingRegister", "registers", "uint16")]
    [InlineData("coil", "direct", null)]
    [InlineData("analogInput", "analog", null)]
    [InlineData("binaryValue", "direct", null)]
    public void NewPointsGetTheUsualTypeOfTheirAddress(string area, string mode, string? format)
    {
        PointInput read = PointTableMapping.Apply(Row(("設備", "AHU-01"), ("點位名稱", "溫度")), null, area, problems.Add);

        Assert.Empty(problems);
        Assert.Equal((mode, format), (read.Decode!.Mode, read.Decode.Format));
        Assert.Null(read.Alarm);
        Assert.False(read.Writable);
    }

    [Fact]
    public void AlarmWithoutTextOrLevelGetsDefaults()
    {
        PointInput read = PointTableMapping.Apply(
            Row(("設備", "AHU-01"), ("點位名稱", "故障"), ("警報條件", "1時")), null, "coil", problems.Add);

        Assert.Empty(problems);
        Assert.Equal(new AlarmInput(true, "on", null, "AHU-01 故障", 3), read.Alarm);
    }

    [Fact]
    public void ChangingToReadOnlyRemovesControlSettings()
    {
        PointInput read = PointTableMapping.Apply(Row(("點位名稱", "點位"), ("讀寫", "唯讀")),
            Existing(new DecodeInput("direct")), null, problems.Add);

        Assert.Equal((false, false, null), (read.Writable, read.Pulse, read.FeedbackTimeoutMs));
    }

    [Theory]
    [InlineData("資料型別", "整數", "資料型別「整數」不正確")]
    [InlineData("資料型別", "位元 16", "資料型別「位元 16」不正確")]
    [InlineData("資料型別", "3", "資料型別「3」不正確")]
    [InlineData("小數位", "a", "小數位須為整數")]
    [InlineData("倍率", "a", "倍率須為數字")]
    [InlineData("反向", "Y", "反向只能填")]
    [InlineData("讀寫", "寫", "讀寫只能填")]
    [InlineData("警報條件", "大於", "警報條件只能填")]
    [InlineData("警報條件", "高於", "警報值須為數字")]
    [InlineData("警報文字", "太熱", "沒有警報條件")]
    public void InvalidCellsAreExplained(string column, string text, string expected)
    {
        PointTableMapping.Apply(Row(("設備", "AHU-01"), ("點位名稱", "溫度"), (column, text)), null, "holdingRegister", problems.Add);

        Assert.Contains(expected, Assert.Single(problems), StringComparison.Ordinal);
    }
}
