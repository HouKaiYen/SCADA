using System.Text.Json;
using Scada.Server.Modules;
using Scada.Server.Modules.DataImport.DeviceTemplates;

namespace Scada.Server.Tests.DataImport;

public sealed class DeviceTemplateRulesTests
{
    private static DeviceTemplatePointInput Point(string area = "holdingRegister", int address = 0, string? format = "uint32",
        string? meterItem = null) => new("電量", area, address, format, null, null, 1, "kWh", meterItem, null);

    private static DeviceTemplateInput Meter(params DeviceTemplatePointInput[] points) =>
        new(0, "三迴路電表", "modbus", "energy", "electric", 3, 100, 64, 512, points);

    private static string[] Paths(DeviceTemplateInput input) => [.. DeviceTemplateRules.Validate(input).ToDictionary().Keys.Order(StringComparer.Ordinal)];

    [Fact]
    public void CompleteTemplateIsAccepted() =>
        Assert.False(DeviceTemplateRules.Validate(Meter(Point(meterItem: "energy"))).HasErrors);

    [Fact]
    public void BacnetTemplateUsesObjectTypes()
    {
        DeviceTemplateInput valid = Meter(Point("analogInput", 4_194_302, null)) with { Protocol = "bacnet" };
        Assert.False(DeviceTemplateRules.Validate(valid).HasErrors);
        Assert.Equal(["points[0].area"], Paths(valid with { Points = [Point()] }));
    }

    [Fact]
    public void EveryProblemIsReportedAtOnce() => Assert.Equal(
        ["coilBlock", "loopStride", "loops", "meterKind", "name", "points", "registerBlock", "subsystemId"],
        Paths(new DeviceTemplateInput(0, " ", "modbus", "unknown", "gas", 65, -1, 126, 0, [])));

    [Fact]
    public void PointProblemsNameTheirRow() => Assert.Equal(
        ["points[0].address", "points[1].area", "points[2].format", "points[3].meterItem", "points[4].name"],
        Paths(Meter(Point(address: 65536), Point("analogInput"), Point(format: "text"), Point(meterItem: "flow"),
            Point() with { Name = "" })));

    [Fact]
    public void NumericFormatNamesAreRejected() => Assert.Equal(["points[0].format"], Paths(Meter(Point(format: "2"))));

    [Fact]
    public void UnknownProtocolIsRejected() => Assert.Contains("protocol", Paths(Meter(Point()) with { Protocol = "opc" }));

    [Theory]
    [InlineData("""{"decode":{"mode":"registerBit","bit":3}}""", false)]
    [InlineData("""[1]""", true)]
    [InlineData(""" "text" """, true)]
    public void OtherSettingsMustBeAnObject(string json, bool rejected) => Assert.Equal(
        rejected ? ["points[0].settings"] : [],
        Paths(Meter(Point() with { Settings = JsonElement.Parse(json) })));

    [Fact]
    public void OversizedOtherSettingsAreRejected() => Assert.Equal(["points[0].settings"],
        Paths(Meter(Point() with { Settings = JsonSerializer.SerializeToElement(new { text = new string('字', 20_000) }) })));

    [Fact]
    public void MissingRowIsRejected() => Assert.Equal(["points[0]"], Paths(Meter([null!])));
}
