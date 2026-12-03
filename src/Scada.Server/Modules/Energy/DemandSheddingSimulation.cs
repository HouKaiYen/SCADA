namespace Scada.Server.Modules.Energy;

internal sealed record DemandReading(DateTimeOffset At, double? Kilowatts);
internal sealed record DemandStage(double ShedAbove, double RestoreAtOrBelow, TimeSpan Delay, Guid[] Devices);
internal sealed record DemandDeviceFeedback(Guid DeviceId, bool IsShed);
internal sealed record DemandStageEvent(int Stage, string Direction, DateTimeOffset At, double Kilowatts, Guid[] Devices)
{
    public DemandDeviceFeedback[] Feedback { get; init; } = [];
}

internal sealed class DemandSheddingSimulation
{
    private readonly DemandStage[] stages;

    public DemandSheddingSimulation(int? stageCount, IReadOnlyList<DemandStage> stages)
    {
        int count = stageCount ?? 3;
        if (count is not (2 or 3) || stages.Count != count)
        {
            throw new ArgumentException("Configure exactly two or three demand stages.");
        }

        for (int index = 0; index < count; index++)
        {
            DemandStage stage = stages[index];
            if (!double.IsFinite(stage.ShedAbove) || !double.IsFinite(stage.RestoreAtOrBelow)
                || stage.RestoreAtOrBelow < 0 || stage.RestoreAtOrBelow >= stage.ShedAbove
                || stage.Delay < TimeSpan.Zero || stage.Devices.Length == 0
                || stage.Devices.Contains(Guid.Empty) || stage.Devices.Distinct().Count() != stage.Devices.Length
                || (index > 0 && (stage.ShedAbove <= stages[index - 1].ShedAbove
                    || stage.RestoreAtOrBelow < stages[index - 1].RestoreAtOrBelow)))
            {
                throw new ArgumentException("Demand stages must have ordered thresholds, delays and valid device groups.");
            }
        }

        this.stages = stages.Select(stage => stage with { Devices = [.. stage.Devices] }).ToArray();
    }

    public static bool CanReduce(IReadOnlyList<DemandStage> previous, int stageCount) =>
        stageCount is 2 or 3 && previous.Skip(stageCount).All(stage => stage.Devices.Length == 0);

    public DemandStageEvent[] Run(IReadOnlyList<DemandReading> readings)
    {
        List<DemandStageEvent> history = [];
        int active = 0;
        (int Stage, bool Restore, DateTimeOffset Since)? pending = null;
        DateTimeOffset? previous = null;
        foreach (DemandReading reading in readings)
        {
            if (previous is not null && reading.At <= previous)
            {
                throw new ArgumentException("Demand readings must be ordered by strictly increasing time.");
            }

            previous = reading.At;
            if (reading.Kilowatts is not double demand || !double.IsFinite(demand) || demand < 0)
            {
                pending = null;
                continue;
            }

            while (true)
            {
                bool restore = active > 0 && demand <= stages[active - 1].RestoreAtOrBelow;
                bool shed = active < stages.Length && demand > stages[active].ShedAbove;
                if (!restore && !shed)
                {
                    pending = null;
                    break;
                }

                int index = restore ? active - 1 : active;
                if (pending is null || pending.Value.Stage != index || pending.Value.Restore != restore)
                {
                    pending = (index, restore, reading.At);
                }

                DemandStage stage = stages[index];
                if (reading.At - pending.Value.Since < stage.Delay)
                {
                    break;
                }

                history.Add(new DemandStageEvent(index + 1, restore ? "restore" : "shed", reading.At, demand, [.. stage.Devices]));
                active += restore ? -1 : 1;
                pending = null;
            }
        }

        return AddFeedback(history);
    }

    internal static DemandStageEvent[] AddFeedback(IEnumerable<DemandStageEvent> history)
    {
        Dictionary<Guid, int> activeStagesByDevice = [];
        return history.Select(stageEvent =>
        {
            int change = stageEvent.Direction == "shed" ? 1 : -1;
            DemandDeviceFeedback[] feedback = stageEvent.Devices.Select(deviceId =>
            {
                int activeStages = activeStagesByDevice.GetValueOrDefault(deviceId) + change;
                activeStagesByDevice[deviceId] = activeStages;
                return new DemandDeviceFeedback(deviceId, activeStages > 0);
            }).ToArray();
            return stageEvent with { Feedback = feedback };
        }).ToArray();
    }
}
