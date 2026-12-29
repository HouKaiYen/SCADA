namespace Scada.Server.Tests.Architecture;

/// <summary>分層規則本身的判斷（以假設的引用驗證）。</summary>
public sealed class ModuleLayerRuleTests
{
    [Fact]
    public void LowerLayerUsingUpperLayerIsReported() =>
        AssertViolations([new("Equipment.EquipmentService", "Alarms.AlarmService")],
            "反向 Equipment.EquipmentService -> Alarms.AlarmService");

    [Fact]
    public void UpperLayerMayUseLowerLayer() =>
        AssertViolations([new("Alarms.AlarmService", "Equipment.EquipmentService")]);

    [Fact]
    public void PeersMayBeUsedInOneDirection() =>
        AssertViolations([new("Energy.EnergyModule", "Alarms.AlarmService")]);

    [Fact]
    public void PeersUsingEachOtherAreReported() =>
        AssertViolations(
            [new("Energy.EnergyModule", "Alarms.AlarmService"), new("Alarms.AlarmService", "Energy.EnergyModule")],
            "互相 Alarms.AlarmService -> Energy.EnergyModule",
            "互相 Energy.EnergyModule -> Alarms.AlarmService");

    [Fact]
    public void PeersUsingEachOtherThroughAThirdModuleAreReported() =>
        AssertViolations(
            [new("Energy.A", "Alarms.B"), new("Alarms.B", "Graphics.C"), new("Graphics.C", "Energy.A")],
            "互相 Alarms.B -> Graphics.C",
            "互相 Energy.A -> Alarms.B",
            "互相 Graphics.C -> Energy.A");

    [Fact]
    public void InternalTypesOfOtherModulesAreReported() =>
        AssertViolations([new("Alarms.AlarmService", "Equipment.PointSettings.PointStore")],
            "內部 Alarms.AlarmService -> Equipment.PointSettings.PointStore");

    [Fact]
    public void DataTypesOfOtherModulesMayBeUsedButStillFollowLayers()
    {
        AssertViolations([new("Screens.PageReader", "EquipmentControl.Schedules.Schedule", TargetIsData: true)]);
        AssertViolations([new("Equipment.EquipmentService", "EquipmentControl.Schedules.Schedule", TargetIsData: true)],
            "反向 Equipment.EquipmentService -> EquipmentControl.Schedules.Schedule");
    }

    [Fact]
    public void InternalTypesMayBeUsedWithinTheModule() =>
        AssertViolations([new("Energy.EnergyModule", "Energy.Meters.MeterService")]);

    [Fact]
    public void EachProtocolIsItsOwnModule() =>
        AssertViolations(
            [new("Sampling.Reader", "Communication.Modbus.ModbusDriver"), new("Communication.Modbus.ModbusDriver", "Communication.RoundPause"),
                new("Sampling.Reader", "Communication.Modbus.Frames.Frame")],
            "內部 Sampling.Reader -> Communication.Modbus.Frames.Frame");

    private static void AssertViolations(ModuleReference[] references, params string[] expected) =>
        Assert.Equal(expected, ModuleLayers.FindViolations(references));
}
