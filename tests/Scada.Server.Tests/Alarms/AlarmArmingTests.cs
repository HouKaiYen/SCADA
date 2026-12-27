using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Alarms;

namespace Scada.Server.Tests.Alarms;

/// <summary>點位警報開關：關閉時有提供開關的來源不判斷警報；沒有提供開關的來源一律判斷。</summary>
public sealed class AlarmArmingTests
{
    private static readonly Guid Rule = Guid.NewGuid();
    private static readonly Guid Point = Guid.NewGuid();

    [Fact]
    public void SwitchOffSilencesOnlySourcesThatOfferASwitch()
    {
        AlarmSource withSwitch = new(Rule, Point, 1, HasArming: true);
        Assert.True(AlarmEvaluation.IsDisarmed(withSwitch, armed: false), "有開關且關閉，不產生警報");
        Assert.False(AlarmEvaluation.IsDisarmed(withSwitch, armed: true), "有開關且開啟，依條件判斷");
        Assert.False(AlarmEvaluation.IsDisarmed(new AlarmSource(Rule, Point, 1), armed: false),
            "取消提供警報開關後，殘留的關閉狀態不再影響警報");
    }
}
