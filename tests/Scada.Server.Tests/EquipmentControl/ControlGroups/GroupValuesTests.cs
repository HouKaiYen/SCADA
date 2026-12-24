using Scada.Server.Modules.EquipmentControl.ControlGroups;

namespace Scada.Server.Tests.EquipmentControl.ControlGroups;

/// <summary>規格 control-groups「套用時換算」：成員保存顯示值，套用時依當下點位設定換成寫入值。</summary>
public sealed class GroupValuesTests
{
    [Theory]
    [InlineData(0, 0)]
    [InlineData(50, 128)]
    [InlineData(60, 153)]
    [InlineData(100, 255)]
    public void SteplessDimmingPercentIsScaledToTheWriteRange(double percent, double raw)
    {
        Assert.Equal(raw, GroupValues.ToRaw(percent, new ValueScale(true, 0, 255, [])));
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(101)]
    [InlineData(double.NaN)]
    public void PercentOutsideTheSliderIsRejected(double percent)
    {
        Assert.Null(GroupValues.ToRaw(percent, new ValueScale(true, 0, 255, [])));
    }

    [Fact]
    public void SteppedDimmingOnlyAcceptsOneOfTheSteps()
    {
        ValueScale steps = new(false, 0, 0, [0, 30, 70, 100]);

        Assert.Equal(70, GroupValues.ToRaw(70, steps));
        Assert.Null(GroupValues.ToRaw(50, steps));
    }

    [Theory]
    [InlineData(2700, 0)]
    [InlineData(4600, 50)]
    [InlineData(6500, 100)]
    public void SteplessColorTemperatureIsScaledFromKelvin(double kelvin, double raw)
    {
        Assert.Equal(raw, GroupValues.ToRaw(kelvin, new ValueScale(true, 0, 100, [], 2700, 6500)));
    }

    [Theory]
    [InlineData(2600)]
    [InlineData(6600)]
    public void KelvinOutsideTheRangeIsRejected(double kelvin)
    {
        Assert.Null(GroupValues.ToRaw(kelvin, new ValueScale(true, 0, 100, [], 2700, 6500)));
    }

    [Fact]
    public void OtherPointsAreWrittenAsStored()
    {
        Assert.Equal(26, GroupValues.ToRaw(26, null));
    }
}
