namespace Scada.Server.Modules.Energy.DemandShedding;

/// <summary>所有階段共用的門檻與延遲（秒）。</summary>
internal sealed record DemandLimits(double ThresholdKw, int DelaySec, double RestoreBelowKw, int RestoreDelaySec);

/// <summary>超過門檻、可復歸各自開始計時的時間。</summary>
internal readonly record struct DemandTimers(DateTimeOffset? AboveSince, DateTimeOffset? BelowSince);

internal enum DemandAction
{
    None,
    Shed,
    Restore
}

/// <summary>
/// 卸載與復歸的判斷：依目前需量與已卸載的階段，決定下一步卸載或復歸哪個階段。
/// </summary>
internal static class DemandSheddingRules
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
}
