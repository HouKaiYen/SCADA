using Scada.Server.Modules.Acquisition.History;
using static Scada.Server.Modules.Equipment.PointSettings.EquipmentPointPlanner;

namespace Scada.Server.Modules.Equipment.PointSettings;

/// <summary>點位設定的填寫規則，不需要讀取資料庫。</summary>
internal static class EquipmentPointRules
{
    private static readonly string[] Conditions = ["on", "off", "above", "below", "code"];

    private static readonly short[] Levels = [1, 3, 5];

    public static List<Problem> ValidateFields(PointInput point, HashSet<Guid> seen, Guid[] taken)
    {
        List<Problem> problems = [];
        Guid? id = point.Id;
        string name = point.Name?.Trim() ?? "";
        if (id is not Guid pointId || pointId == Guid.Empty || point.Decode is null || name.Length is 0 or > 160)
        {
            problems.Add(new Problem(id, "invalidPoint"));
            return problems;
        }
        if (!seen.Add(pointId))
        {
            problems.Add(new Problem(id, "invalidPoint", "id"));
            return problems;
        }
        if (taken.Contains(pointId))
        {
            problems.Add(new Problem(id, "pointTaken", "id"));
        }
        if (point.Icon is { Length: 0 or > 64 } || point.OffText is { Length: > 64 } || point.OnText is { Length: > 64 }
            || point.Unit is { Length: > 32 } || point.CodeRadix is not (null or 10 or 16)
            || point.History is { PeriodSec: < HistorySampling.MinPeriodSec or > HistorySampling.MaxPeriodSec }
                or { ChangeBy: < 0 })
        {
            problems.Add(new Problem(id, "invalidSettings"));
        }
        if (((point.Pulse || point.FeedbackPointId is not null || point.FeedbackTimeoutMs is not null) && !point.Writable)
            || point.FeedbackTimeoutMs is < 100 or > 60000)
        {
            problems.Add(new Problem(id, "invalidControl"));
        }

        StateInput[] states = point.States ?? [];
        if (states.Any(state => state is null || state.Code is null || state.Text?.Trim() is not { Length: > 0 and <= 64 }
                || state.Level is not null && !Levels.Contains(state.Level.Value)
                || state.Icon is { Length: 0 or > 64 } || state.IconState is { Length: 0 or > 32 })
            || states.Where(state => state?.Code is not null).GroupBy(state => state.Code).Any(group => group.Count() > 1)
            || states.Count(state => state?.IsOn == true) > 1
            || states.Length > 0 && point.Decode.Mode is not ("codeMap" or "bitField" or "bitCombo")
            || point.Decode.Mode == "bitCombo" && states.Length == 0)
        {
            problems.Add(new Problem(id, "invalidState", "states"));
        }

        if (point.Alarm is AlarmInput alarm)
        {
            // 位元欄位沒有代碼對照時以數值判斷，有代碼對照時與代碼點位相同
            bool coded = point.Decode.Mode is "codeMap" or "bitCombo" || point.Decode.Mode == "bitField" && states.Length > 0;
            bool numeric = point.Decode.Mode is "registers" or "analog" || point.Decode.Mode == "bitField" && states.Length == 0;
            bool valid = alarm.Condition is string condition && Conditions.Contains(condition)
                && (condition is "above" or "below") == numeric && (condition == "code") == coded
                && (alarm.Threshold is not null) == numeric
                // 多狀態點位的警報文字可留白，依各狀態的預設格式產生
                && alarm.Text?.Trim() is { Length: <= 160 } text && (text.Length > 0 || condition == "code")
                && alarm.Level is short level && Levels.Contains(level);
            if (!valid)
            {
                problems.Add(new Problem(id, "invalidAlarm", "alarm"));
            }
        }
        return problems;
    }

    public static List<Problem> ValidateLinks(PublishInput input, HashSet<Guid> inputIds)
    {
        List<Problem> problems = [];
        Dictionary<Guid, PointInput> byId = input.Points!.Where(point => point.Id is not null)
            .GroupBy(point => point.Id!.Value).ToDictionary(group => group.Key, group => group.First());
        foreach (PointInput point in input.Points!.Where(point => point.FeedbackPointId is not null))
        {
            if (point.FeedbackPointId == point.Id || !inputIds.Contains(point.FeedbackPointId!.Value))
            {
                problems.Add(new Problem(point.Id, "invalidFeedback", "feedbackPointId"));
            }
        }
        if (input.RunPointId is Guid run && (!byId.TryGetValue(run, out PointInput? runPoint) || runPoint.Writable))
        {
            problems.Add(new Problem(input.RunPointId, "invalidRunPoint", "runPointId"));
        }
        Guid[] cells = [.. input.CardRows!.SelectMany(row => row)];
        if (cells.Distinct().Count() != cells.Length || cells.Any(cell => !inputIds.Contains(cell)))
        {
            problems.Add(new Problem(null, "invalidCardRows", "cardRows"));
        }
        return problems;
    }

    public static List<Problem> ValidateDimmer(LightingInput lighting, Func<Guid?, bool> controllable)
    {
        List<Problem> problems = [];
        if (lighting.Dimmer is not DimmerInput dimmer)
        {
            return problems;
        }

        if (dimmer.Mode is not ("stepless" or "steps"))
        {
            problems.Add(new Problem(null, "invalidLighting", "lighting.dimmer.mode"));
            return problems;
        }
        if (dimmer.PointId is not null && (!controllable(dimmer.PointId) || dimmer.PointId == lighting.SwitchPointId))
        {
            problems.Add(new Problem(dimmer.PointId, "invalidLighting", "lighting.dimmer.pointId"));
        }
        if (dimmer.Mode == "stepless"
            && !(dimmer.Min is double min && dimmer.Max is double max && double.IsFinite(min) && double.IsFinite(max) && min < max))
        {
            problems.Add(new Problem(null, "invalidLighting", "lighting.dimmer.range"));
        }
        if (dimmer.Mode == "steps"
            && !(dimmer.Steps is { Length: >= 2 and <= 12 } steps
                && steps.All(step => step is { Value: double value } && double.IsFinite(value) && (step.Name ?? "").Trim().Length <= 40)
                && steps.Select(step => step.Value).Distinct().Count() == steps.Length))
        {
            problems.Add(new Problem(null, "invalidLighting", "lighting.dimmer.steps"));
        }
        return problems;
    }

    public static List<Problem> ValidateColorTemp(LightingInput lighting, Func<Guid?, bool> controllable)
    {
        List<Problem> problems = [];
        if (lighting.ColorTemp is not ColorTempInput colorTemp)
        {
            return problems;
        }

        if (colorTemp.Mode is not ("stepless" or "steps"))
        {
            problems.Add(new Problem(null, "invalidLighting", "lighting.colorTemp.mode"));
            return problems;
        }
        if (colorTemp.PointId is not null && (!controllable(colorTemp.PointId)
            || colorTemp.PointId == lighting.SwitchPointId || colorTemp.PointId == lighting.Dimmer?.PointId))
        {
            problems.Add(new Problem(colorTemp.PointId, "invalidLighting", "lighting.colorTemp.pointId"));
        }
        if (colorTemp.Mode == "stepless"
            && !(colorTemp.Min is double min && colorTemp.Max is double max && double.IsFinite(min) && double.IsFinite(max) && min < max
                && IsKelvin(colorTemp.KelvinMin) && IsKelvin(colorTemp.KelvinMax)))
        {
            problems.Add(new Problem(null, "invalidLighting", "lighting.colorTemp.range"));
        }
        if (colorTemp.Mode == "steps"
            && !(colorTemp.Steps is { Length: >= 2 and <= 12 } steps
                && steps.All(step => step is { Value: double value } && double.IsFinite(value) && IsKelvin(step.Kelvin)
                    && (step.Name ?? "").Trim().Length <= 40)
                && steps.Select(step => step.Value).Distinct().Count() == steps.Length))
        {
            problems.Add(new Problem(null, "invalidLighting", "lighting.colorTemp.steps"));
        }
        return problems;
    }

    private static bool IsKelvin(double? value) => value is double kelvin && double.IsFinite(kelvin) && kelvin > 0;
}
