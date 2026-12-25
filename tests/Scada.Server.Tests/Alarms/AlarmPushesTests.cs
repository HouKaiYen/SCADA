using Scada.Server.Modules.Alarms;

namespace Scada.Server.Tests.Alarms;

public sealed class AlarmPushesTests
{
    private static readonly Guid Equipment = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid Page = Guid.Parse("22222222-2222-2222-2222-222222222222");

    [Fact]
    public void EquipmentOnAPageOpensThatPage() =>
        Assert.Equal($"/monitoring/subsystems/fire?page={Page:D}", AlarmPushes.Href("fire", Equipment, Page));

    [Fact]
    public void EquipmentWithoutAPageOpensTheSubsystem() =>
        Assert.Equal("/monitoring/subsystems/energy", AlarmPushes.Href("energy", Equipment, null));

    [Fact]
    public void AlarmWithoutEquipmentHasNoTarget() =>
        Assert.Null(AlarmPushes.Href("fire", null, null));
}
