using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.EquipmentControl.Targets;

namespace Scada.Server.Modules.EquipmentControl.Writing;

/// <summary>寫入設備後以實際值點位確認結果。</summary>
internal sealed class FeedbackConfirmation(TimeProvider clock)
{
    /// <summary>等實際值點位讀到要求的值；逾時未達成為 timedOut。</summary>
    public async Task ConfirmAsync(ScadaDbContext database, EquipmentControlAudit audit, DeviceTarget target,
        CancellationToken token)
    {
        double requested = audit.Value;
        long started = clock.GetTimestamp();
        do
        {
            PointSample? sample = await database.Set<PointSample>().AsNoTracking()
                .Where(row => row.PointId == target.FeedbackPointId).OrderByDescending(row => row.SampledAt)
                .FirstOrDefaultAsync(token);
            if (sample is { Quality: "good", Value: double observed })
            {
                audit.ObservedValue = observed;
                if (Math.Abs(observed - requested) <= Math.Max(1e-6, Math.Abs(requested) * 1e-6))
                {
                    audit.Feedback = "confirmed";
                    return;
                }
            }

            await Task.Delay(TimeSpan.FromMilliseconds(100), clock, token);
        }
        while (clock.GetElapsedTime(started) < target.Timeout);

        audit.Feedback = "timedOut";
        audit.Reason = ControlReasons.TimedOut;
    }
}
