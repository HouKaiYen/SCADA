using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Points;

namespace Scada.Server.Tests.Alarms;

public sealed class AlarmJudgeTests
{
    private static readonly Guid Rule = Guid.NewGuid();

    [Fact]
    public void UnreadableSourcesMakeTheResultIncompleteWithoutHidingTriggeredOnes()
    {
        Guid triggered = Guid.NewGuid(), bad = Guid.NewGuid(), disabled = Guid.NewGuid();
        Dictionary<Guid, PointSample> latest = new()
        {
            [triggered] = new(triggered, DateTime.UtcNow, 1, "good"),
            [bad] = new(bad, DateTime.UtcNow, 1, "bad"),
            [disabled] = new(disabled, DateTime.UtcNow, 1, "good"),
        };

        AlarmEvaluation.Outcome outcome = AlarmEvaluation.Judge(
            [Input(triggered), Input(bad), Input(disabled, enabled: false)], latest);

        Assert.True(outcome.Incomplete);
        Assert.Equal([triggered], outcome.Triggered);
    }

    private static AlarmEvaluation.Input Input(Guid point, bool enabled = true) =>
        new(new AlarmSource(Rule, point, 1), enabled, Armed: true);
}
