using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Sampling;

namespace Scada.Server.Modules.EquipmentControl.Writing;

/// <summary>模擬點位的寫入與回饋確認。</summary>
internal sealed class SimulatedControlWriter(SimulatedPointDriver driver, TimeProvider clock)
{
    public async Task WriteSimulatedAsync(ScadaDbContext database, Prepared item, CancellationToken token)
    {
        driver.SetReading(item.Target.Address, item.Audit.Value);
        item.Audit.ExecutedAt = clock.GetUtcNow();
        item.Audit.Outcome = "written";
        await database.SaveChangesAsync(token);
        long started = clock.GetTimestamp();
        do
        {
            item.Audit.ObservedValue = await driver.ReadAsync(item.FeedbackAddress, token);
            if (item.Audit.ObservedValue == item.Audit.Value)
            {
                item.Audit.Feedback = "confirmed";
                return;
            }

            await Task.Delay(TimeSpan.FromMilliseconds(25), clock, token);
        }
        while (clock.GetElapsedTime(started) < item.Timeout);

        item.Audit.Feedback = "timedOut";
        item.Audit.Reason = ControlReasons.TimedOut;
    }
}
