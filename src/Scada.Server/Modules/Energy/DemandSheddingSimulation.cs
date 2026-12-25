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

/// <summary>已卸載的階段數，以及超過門檻、可復歸各自開始計時的時間。</summary>
internal readonly record struct DemandProgress(int Shed, DateTimeOffset? AboveSince, DateTimeOffset? BelowSince);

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

    /// <summary>
    /// 依目前的實際需量（已反映卸載的部分）決定下一步，一次最多一個階段。
    /// estimatedKw 的長度即設定的階段數；讀不到需量時計時歸零。回傳的 Stage 由 1 起算。
    /// </summary>
    public static (DemandProgress Next, DemandAction Action, int Stage) Step(DemandLimits limits,
        IReadOnlyList<double> estimatedKw, DemandProgress progress, DateTimeOffset at, double? kilowatts)
    {
        (int shed, DateTimeOffset? aboveSince, DateTimeOffset? belowSince) = progress;
        if (kilowatts is not double demand || !double.IsFinite(demand))
        {
            return (new(shed, null, null), DemandAction.None, 0);
        }

        if (demand > limits.ThresholdKw)
        {
            aboveSince ??= at;
            if (shed < estimatedKw.Count && at - aboveSince >= TimeSpan.FromSeconds(limits.DelaySec))
            {
                return (new(shed + 1, at, null), DemandAction.Shed, shed + 1);
            }

            return (new(shed, aboveSince, null), DemandAction.None, 0);
        }

        // 超出設定階段數的部分（改成較少階段時仍在卸載）維持現狀
        if (shed == 0 || shed > estimatedKw.Count || demand + estimatedKw[shed - 1] >= limits.RestoreBelowKw)
        {
            return (new(shed, null, null), DemandAction.None, 0);
        }

        belowSince ??= at;
        return at - belowSince >= TimeSpan.FromSeconds(limits.RestoreDelaySec)
            ? (new(shed - 1, null, at), DemandAction.Restore, shed)
            : (new(shed, null, belowSince), DemandAction.None, 0);
    }

    /// <summary>以未卸載時的需量重播：有效需量為實際需量扣除已卸載階段的預估卸載量。</summary>
    public static DemandStageEvent[] Run(DemandLimits limits, IReadOnlyList<DemandStage> stages,
        IReadOnlyList<DemandReading> readings)
    {
        double[] estimated = [.. stages.Select(stage => stage.EstimatedKw ?? 0)];
        List<DemandStageEvent> history = [];
        DemandProgress progress = default;
        DateTimeOffset? previous = null;
        foreach (DemandReading reading in readings)
        {
            if (previous is not null && reading.At <= previous)
            {
                throw new ArgumentException("Demand readings must be ordered by strictly increasing time.");
            }

            previous = reading.At;
            (progress, DemandAction action, int stage) = Step(limits, estimated, progress, reading.At,
                reading.Kilowatts - estimated.Take(progress.Shed).Sum());
            if (action != DemandAction.None)
            {
                history.Add(new DemandStageEvent(stage, action == DemandAction.Shed ? Shed : Restore, reading.At,
                    reading.Kilowatts!.Value, [.. stages[stage - 1].Devices]));
            }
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
