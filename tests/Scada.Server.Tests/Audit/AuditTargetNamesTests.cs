using Scada.Server.Modules.Audit;

namespace Scada.Server.Tests.Audit;

public sealed class AuditTargetNamesTests
{
    [Theory]
    [InlineData("site.configuration.save", "site-configuration", "案場配置")]
    [InlineData("acquisition.connection.create", "modbus-connection", "Modbus 連線")]
    [InlineData("licensing.import", "offline-license", "離線授權")]
    [InlineData("role.save", "roles", "角色")]
    public async Task FixedTargetsShowTheirChineseName(string operation, string target, string expected)
    {
        // 固定對象不需查資料庫
        AuditTargetNames names = new([]);
        Assert.Equal([expected], await names.ResolveAsync([(operation, target, null)], CancellationToken.None));
    }

    [Fact]
    public async Task UnknownOrMissingTargetsStayEmpty()
    {
        AuditTargetNames names = new([]);
        Assert.Equal([null, null], await names.ResolveAsync([("session.create", null, null), ("role.delete", "custom-code", null)],
            CancellationToken.None));
    }

    [Theory]
    [InlineData("equipment.delete", "Equipment")]
    [InlineData("device-template.save", "DeviceTemplate")]
    [InlineData("device-template.delete", "DeviceTemplate")]
    [InlineData("point.rebind", "Point")]
    [InlineData("control.arming", "Point")]
    [InlineData("acquisition.module.create", "Connection")]
    [InlineData("acquisition.address.create", "Module")]
    [InlineData("acquisition.address.delete", "Address")]
    [InlineData("acquisition.connection.disable", "Connection")]
    [InlineData("acquisition.connection.enable", "Connection")]
    [InlineData("acquisition.connection.availability", "Connection")]
    [InlineData("acquisition.module.disable", "Module")]
    [InlineData("control.interlock-publish", "Interlock")]
    [InlineData("control.interlock-enable", "Interlock")]
    [InlineData("control.interlock-disable", "Interlock")]
    [InlineData("control.interlock-delete", "Interlock")]
    [InlineData("acquisition.module.enable", "Module")]
    [InlineData("acquisition.module.availability", "Module")]
    [InlineData("config.version.create", "ConfigVersion")]
    [InlineData("config.version.delete", "ConfigVersion")]
    [InlineData("config.version.export", "ConfigVersion")]
    [InlineData("config.version.import", "ConfigVersion")]
    [InlineData("config.restore", "ConfigVersion")]
    public void OperationsMapToTheEntityTheirRouteIdPointsAt(string operation, string kind) =>
        Assert.Equal(kind, AuditTargetNames.KindOf(operation)?.ToString());

    [Fact]
    public void DeletedLabelShowsFirstEightCharactersOfTheId() =>
        Assert.Equal("已刪除（12345678）", AuditTargetNames.Deleted(Guid.Parse("12345678-1234-1234-1234-123456789abc")));

    [Fact]
    public void DeletedLabelPrefersTheNameSavedAtTheTime() =>
        Assert.Equal("無人關燈（已刪除）", AuditTargetNames.Deleted(Guid.NewGuid(), "無人關燈"));
}
