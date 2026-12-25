namespace Scada.Server.Modules.Energy;

internal sealed record DemandReading(DateTimeOffset At, double? Kilowatts);

/// <summary>
/// 一個卸載階段。EstimatedKw、警報欄位為目前的設定；ShedAbove、RestoreAtOrBelow、Delay 只出現在舊版保存的歷史批次。
/// </summary>
internal sealed record DemandStage(Guid[] Devices)
{
    public double? EstimatedKw { get; init; }
    public string? AlarmLevel { get; init; }
    public string? AlarmText { get; init; }
    public double? ShedAbove { get; init; }
    public double? RestoreAtOrBelow { get; init; }
    public TimeSpan? Delay { get; init; }
}

/// <summary>所有階段共用的門檻與延遲（秒）。</summary>
internal sealed record DemandLimits(double ThresholdKw, int DelaySec, double RestoreBelowKw, int RestoreDelaySec);

internal sealed record DemandDeviceFeedback(Guid DeviceId, bool IsShed);

internal sealed record DemandStageEvent(int Stage, string Direction, DateTimeOffset At, double Kilowatts, Guid[] Devices)
{
    public DemandDeviceFeedback[] Feedback { get; init; } = [];
}

/// <summary>超過門檻、可復歸各自開始計時的時間。</summary>
internal readonly record struct DemandTimers(DateTimeOffset? AboveSince, DateTimeOffset? BelowSince);

internal enum DemandAction
{
    None,
    Shed,
    Restore
}

/// <summary>
/// 卸載與復歸的計算，重播與實際執行共用；規則與 web 的 load-shedding-sim.ts 相同。
/// </summary>
internal static class DemandSheddingSimulation
{
    public const string Shed = "shed";
    public const string Restore = "restore";

    /// <summary>停用時結束卸載，設備維持現狀；只出現在實際執行的事件。</summary>
    public const string End = "end";

    /// <summary>
    /// 依目前的實際需量（已反映卸載的部分）決定下一步，一次最多一個階段。階段由 1 起算，只卸載 stageCount 以內的階段；
    /// 超出的已卸載階段（改成較少階段時）仍依復歸條件復歸。讀不到需量時計時歸零。
    /// </summary>
    public static (DemandTimers Next, DemandAction Action, int Stage) Step(DemandLimits limits,
        IReadOnlyList<double> estimatedKw, int stageCount, IReadOnlySet<int> shed, DemandTimers timers, DateTimeOffset at, double? kilowatts)
    {
        if (kilowatts is not double demand || !double.IsFinite(demand))
        {
            return (default, DemandAction.None, 0);
        }

        if (demand > limits.ThresholdKw)
        {
            DateTimeOffset since = timers.AboveSince ?? at;
            int next = Enumerable.Range(1, stageCount).FirstOrDefault(stage => !shed.Contains(stage));
            return next > 0 && at - since >= TimeSpan.FromSeconds(limits.DelaySec)
                ? (new(at, null), DemandAction.Shed, next)
                : (new(since, null), DemandAction.None, 0);
        }

        int last = shed.DefaultIfEmpty().Max();
        if (last == 0 || demand + estimatedKw[last - 1] >= limits.RestoreBelowKw)
        {
            return (default, DemandAction.None, 0);
        }

        DateTimeOffset below = timers.BelowSince ?? at;
        return at - below >= TimeSpan.FromSeconds(limits.RestoreDelaySec)
            ? (new(null, at), DemandAction.Restore, last)
            : (new(null, below), DemandAction.None, 0);
    }

    /// <summary>以未卸載時的需量重播：有效需量為實際需量扣除已卸載階段的預估卸載量。</summary>
    public static DemandStageEvent[] Run(DemandLimits limits, IReadOnlyList<DemandStage> stages,
        IReadOnlyList<DemandReading> readings)
    {
        double[] estimated = [.. stages.Select(stage => stage.EstimatedKw ?? 0)];
        List<DemandStageEvent> history = [];
        HashSet<int> shed = [];
        DemandTimers timers = default;
        DateTimeOffset? previous = null;
        foreach (DemandReading reading in readings)
        {
            if (previous is not null && reading.At <= previous)
            {
                throw new ArgumentException("Demand readings must be ordered by strictly increasing time.");
            }

            previous = reading.At;
            (timers, DemandAction action, int stage) = Step(limits, estimated, estimated.Length, shed, timers, reading.At,
                reading.Kilowatts - shed.Sum(number => estimated[number - 1]));
            if (action == DemandAction.None)
            {
                continue;
            }

            _ = action == DemandAction.Shed ? shed.Add(stage) : shed.Remove(stage);
            history.Add(new DemandStageEvent(stage, action == DemandAction.Shed ? Shed : Restore, reading.At,
                reading.Kilowatts!.Value, [.. stages[stage - 1].Devices]));
        }

        return AddFeedback(history);
    }

    internal static DemandStageEvent[] AddFeedback(IEnumerable<DemandStageEvent> history)
    {
        Dictionary<Guid, int> activeStagesByDevice = [];
        return history.Select(stageEvent =>
        {
            int change = stageEvent.Direction == Shed ? 1 : -1;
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
