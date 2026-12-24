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
        ValueScale steps = new(false, 0, 0, [new(0, "關"), new(30, "弱"), new(70, "中"), new(100, "強")]);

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

    /// <summary>規格 control-history：紀錄以畫面上的說法顯示調光與色溫的寫入值。</summary>
    [Theory]
    [InlineData(150, "59%")]
    [InlineData(0, "0%")]
    [InlineData(255, "100%")]
    [InlineData(300, null)]
    public void WrittenDimmingValueIsShownAsPercent(double raw, string? text)
    {
        Assert.Equal(text, GroupValues.ToText(raw, new ValueScale(true, 0, 255, [])));
    }

    [Fact]
    public void WrittenColorTemperatureAndStepsUseTheirScreenWording()
    {
        Assert.Equal("4600K", GroupValues.ToText(50, new ValueScale(true, 0, 100, [], 2700, 6500, "K")));
        ValueScale steps = new(false, 0, 0, [new(0, "暖光"), new(50, "自然")]);
        Assert.Equal("暖光", GroupValues.ToText(0, steps));
        Assert.Null(GroupValues.ToText(7, steps));
        Assert.Null(GroupValues.ToText(7, null));
    }

    [Fact]
    public void OtherPointsAreWrittenAsStored()
    {
        Assert.Equal(26, GroupValues.ToRaw(26, null));
    }
}
