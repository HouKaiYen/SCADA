using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;
using static Scada.Server.Modules.Equipment.EquipmentPointPlanner;
using static Scada.Server.Modules.Equipment.EquipmentPointStore;

namespace Scada.Server.Modules.Equipment;

/// <summary>設備點位的讀取、預覽與整批發布。</summary>
internal sealed class EquipmentPointService(ScadaDbContext database, EquipmentPointStore store,
    EquipmentPlacementService placements, AlarmRuleRemoval removal, PointQuota quota)
{
    private const int MaxPoints = 500;
    private const int DisplayOrderShift = 1_000_000;
    private static readonly string[] Conditions = ["on", "off", "above", "below", "code"];
    private static readonly short[] Levels = [1, 3, 5];

    internal sealed record Diff(Guid[] Added, Guid[] Removed, Guid[] Changed);
    internal sealed record AddressChanges(Guid[] Enabled, Guid[] Released);
    private sealed record Plan(PointInput Point, Address Address, PointDecodingRule Rule);
    private sealed record Evaluation(List<Problem> Problems, List<Plan> Plans, List<PointInput> Existing, Diff Diff,
        AddressChanges Addresses);

    public async Task<OperationResult> GetAsync(Guid equipmentId, CancellationToken token)
    {
        EquipmentItem? item = await database.Set<EquipmentItem>().AsNoTracking()
            .SingleOrDefaultAsync(entry => entry.Id == equipmentId, token);
        return item is null ? OperationResult.Missing : OperationResult.Completed(await ViewAsync(item, token));
    }

    public async Task<OperationResult> PreviewAsync(Guid equipmentId, PublishInput input, CancellationToken token)
    {
        if (!IsWellFormed(input))
        {
            return OperationResult.Invalid;
        }
        if (!await database.Set<EquipmentItem>().AnyAsync(entry => entry.Id == equipmentId, token))
        {
            return OperationResult.Missing;
        }

        Evaluation evaluation = await EvaluateAsync(equipmentId, input, token);
        ValidationFailure failure = ToFailure(evaluation.Problems, input.Points!);
        return OperationResult.Completed(new
        {
            errors = failure.ToDictionary(),
            details = evaluation.Problems,
            evaluation.Diff,
            evaluation.Addresses
        });
    }

    public async Task<OperationResult> PublishAsync(Guid equipmentId, PublishInput input, CancellationToken token)
    {
        if (!IsWellFormed(input))
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction? transaction = await DatabaseWrites.BeginUnlessNestedAsync(database, token);
        // 整批匯入時由匯入服務在最後檢查一次額度
        int? used = transaction is null ? null : await quota.BeginAsync(token);
        EquipmentItem? item = await database.Set<EquipmentItem>()
            .FromSql($"SELECT * FROM scada_equipment WHERE id = {equipmentId} FOR UPDATE").SingleOrDefaultAsync(token);
        if (item is null)
        {
            return OperationResult.Missing;
        }
        if (input.Revision != item.Revision || item.Revision == int.MaxValue)
        {
            return OperationResult.Conflict;
        }

        Evaluation evaluation = await EvaluateAsync(equipmentId, input, token);
        if (evaluation.Problems.Count > 0)
        {
            return OperationResult.Rejected(ToFailure(evaluation.Problems, input.Points!));
        }

        await SaveAsync(item, input, evaluation, token);
        await placements.PruneAsync(item, token);
        await database.SaveChangesAsync(token);
        if (used is { } before && await quota.CheckAsync(before, token) is { } problem)
        {
            ValidationFailure failure = new();
            failure.Add("points", problem);
            return OperationResult.Rejected(failure);
        }
        if (transaction is not null)
        {
            await transaction.CommitAsync(token);
        }
        await removal.PublishAsync();
        database.ChangeTracker.Clear();
        return OperationResult.Completed(await ViewAsync(item, token));
    }

    /// <summary>驗證問題轉為欄位路徑（例如 points[3].addressId）與可直接顯示的中文訊息。</summary>
    private static ValidationFailure ToFailure(List<Problem> problems, PointInput[] points)
    {
        Dictionary<Guid, int> indexes = [];
        for (int index = 0; index < points.Length; index++)
        {
            if (points[index].Id is Guid id)
            {
                indexes.TryAdd(id, index);
            }
        }

        ValidationFailure failure = new() { Details = problems };
        foreach (Problem problem in problems)
        {
            bool pointLevel = problem.Code is not ("invalidRunPoint" or "invalidCardRows" or "invalidLighting");
            string path = pointLevel && problem.PointId is Guid id && indexes.TryGetValue(id, out int index)
                ? problem.Field is null ? $"points[{index}]" : $"points[{index}].{problem.Field}"
                : pointLevel ? "points" : problem.Field ?? "";
            failure.Add(path, Message(problem));
        }
        return failure;
    }

    private static string Message(Problem problem) => problem switch
    {
        { Code: "missingRegister", Detail: MissingRegister missing } =>
            $"需要連續的暫存器，尚未建立 {ModbusAddressText(missing.Area, missing.Address)}",
        { Code: "conflict", Detail: Holder { EquipmentName: string equipment } holder } =>
            $"位址已被「{equipment}」的「{holder.PointName}」使用",
        { Code: "conflict", Detail: Holder holder } => $"位址已被「{holder.PointName}」使用",
        { Code: "invalidControl", Field: "writable" } => "此位址不能寫入，只有 Coil、Holding Register 與 BACnet 的輸出、值物件可設為可控制",
        { Code: "invalidControl" } => "按鈕式控制、實際值與逾時只能用在可控制的點位，逾時須為 100–60000 毫秒",
        { Code: "invalidPoint" } => "點位資料不完整：識別碼不可重複，名稱（160 字以內）、位址與解碼方式必填",
        { Code: "pointTaken" } => "點位識別碼已被其他點位使用",
        { Code: "invalidSettings" } => "圖示、顯示文字、單位、代碼進位或歷史儲存設定不正確",
        { Code: "invalidState" } => "狀態代碼不正確：只有代碼對照可設定，代碼不可重複、文字不可空白、等級只能是重大、一般或提示，開代碼最多一個",
        { Code: "invalidAlarm" } => "警報設定不正確：條件須符合點位類型，數值點位須填門檻，警報文字不可空白",
        { Code: "unknownAddress" } => "通訊位址不存在",
        { Code: "unknownSource" } => "小數位或放大倍率的來源位址不存在",
        { Code: "bacnetSource" } => "BACnet 物件不可作為小數位或放大倍率的來源",
        { Code: "addressArea" } => "解碼方式與位址類型不符：位元位址只能直接讀取，暫存器才能用數值、暫存器位元或代碼對照；BACnet 依物件類型決定",
        { Code: "multiStateCode" } => "BACnet 多狀態物件的代碼須自 1 起",
        { Code: "invalidDecoding" } => "解碼設定不正確",
        { Code: "invalidFeedback" } => "實際值必須是此設備的其他點位",
        { Code: "invalidAlarmTarget" } => AlarmTargetRules.Message,
        { Code: "invalidRunPoint" } => "運轉狀態點位必須是此設備的唯讀點位",
        { Code: "invalidCardRows" } => "卡片排列包含不存在或重複的點位",
        { Code: "invalidLighting", Field: "lighting" } => "只有照明子系統的設備可以設定照明功能",
        { Code: "invalidLighting", Field: "lighting.switchPointId" } => "開關控制必須是此設備的可控制點位",
        { Code: "invalidLighting", Field: "lighting.dimmer.mode" } => "調光方式只能是無段或按鍵",
        { Code: "invalidLighting", Field: "lighting.dimmer.pointId" } => "調光點位必須是此設備的可控制點位，且不能與開關控制相同",
        { Code: "invalidLighting", Field: "lighting.dimmer.range" } => "無段調光的最小值必須小於最大值",
        { Code: "invalidLighting", Field: "lighting.dimmer.steps" } => "按鍵調光需要 2 到 12 個檔位，名稱不超過 40 字，寫入的值不可重複",
        { Code: "invalidLighting", Field: "lighting.colorTemp.mode" } => "色溫方式只能是無段或按鍵",
        { Code: "invalidLighting", Field: "lighting.colorTemp.pointId" } => "色溫點位必須是此設備的可控制點位，且不能與開關控制或調光相同",
        { Code: "invalidLighting", Field: "lighting.colorTemp.range" } => "無段色溫的最小寫入值必須小於最大寫入值，且兩端都要填對應的色溫",
        { Code: "invalidLighting", Field: "lighting.colorTemp.steps" } => "按鍵色溫需要 2 到 12 個檔位，名稱不超過 40 字，每檔都要有色溫，寫入的值不可重複",
        _ => "點位設定不正確"
    };

    /// <summary>Modbus 慣用位址寫法：Coil 00001、Discrete Input 10001、Input Register 30001、Holding Register 40001。</summary>
    private static string ModbusAddressText(string area, int address)
    {
        string prefix = area switch
        {
            "coil" => "0",
            "discreteInput" => "1",
            "inputRegister" => "3",
            "holdingRegister" => "4",
            _ => ""
        };
        int number = address + 1;
        return prefix + number.ToString(number > 9999 ? "D5" : "D4", System.Globalization.CultureInfo.InvariantCulture);
    }

    private static bool IsWellFormed(PublishInput input) =>
        input.Revision is not null && input.Points is { Length: <= MaxPoints } points && input.CardRows is not null
        && points.All(point => point is not null) && input.CardRows.All(row => row is not null);

    /// <summary>設備目前的全部內容，結構與發布相同；供修改其中一部分後整批發布。沒有這台設備時為 null。</summary>
    internal async Task<PublishInput?> ReadForEditAsync(Guid equipmentId, CancellationToken token)
    {
        var item = await database.Set<EquipmentItem>().AsNoTracking().Where(entry => entry.Id == equipmentId)
            .Select(entry => new { entry.Revision, entry.RunPointId }).SingleOrDefaultAsync(token);
        return item is null ? null : new PublishInput(item.Revision, item.RunPointId, await CardRowsAsync(equipmentId, token),
            [.. await ReadPointsAsync(equipmentId, token)], await LightingAsync(equipmentId, token));
    }

    private async Task<Guid[][]> CardRowsAsync(Guid equipmentId, CancellationToken token, Guid[]? only = null)
    {
        List<EquipmentCardCell> cells = await database.Set<EquipmentCardCell>().AsNoTracking()
            .Where(cell => cell.EquipmentId == equipmentId && (only == null || only.Contains(cell.PointId))).ToListAsync(token);
        return [.. cells.GroupBy(cell => cell.RowIndex).OrderBy(row => row.Key)
            .Select(row => row.OrderBy(cell => cell.ColumnIndex).Select(cell => cell.PointId).ToArray())];
    }

    private async Task<object> ViewAsync(EquipmentItem item, CancellationToken token)
    {
        int revision = await database.Set<EquipmentItem>().AsNoTracking().Where(entry => entry.Id == item.Id)
            .Select(entry => entry.Revision).SingleAsync(token);
        Guid? runPointId = await database.Set<EquipmentItem>().AsNoTracking().Where(entry => entry.Id == item.Id)
            .Select(entry => entry.RunPointId).SingleAsync(token);
        List<PointInput> points = await ReadPointsAsync(item.Id, token);
        ILookup<Guid, PagePlacement> placed = await placements.OfPointsAsync([.. points.Select(point => point.Id!.Value)], token);
        return new
        {
            equipmentId = item.Id,
            revision,
            runPointId,
            cardRows = await CardRowsAsync(item.Id, token),
            lighting = await LightingAsync(item.Id, token),
            points = points.Select(point => point with { Placements = [.. placed[point.Id!.Value]] })
        };
    }

    /// <summary>照明功能格的內容；沒有設定（沒有資料列）為 null。</summary>
    private async Task<LightingInput?> LightingAsync(Guid equipmentId, CancellationToken token)
    {
        EquipmentLighting? row = await database.Set<EquipmentLighting>().AsNoTracking()
            .SingleOrDefaultAsync(entry => entry.EquipmentId == equipmentId, token);
        if (row is null)
        {
            return null;
        }

        List<DimmerStep> steps = await database.Set<DimmerStep>().AsNoTracking()
            .Where(step => step.EquipmentId == equipmentId).OrderBy(step => step.StepOrder).ToListAsync(token);
        List<ColorTempStep> colorTempSteps = await database.Set<ColorTempStep>().AsNoTracking()
            .Where(step => step.EquipmentId == equipmentId).OrderBy(step => step.StepOrder).ToListAsync(token);
        return new LightingInput(row.SwitchPointId,
            row.DimmerMode is null ? null : new DimmerInput(row.DimmerMode, row.DimmerPointId, row.DimmerMin, row.DimmerMax,
                [.. steps.Select(step => new DimmerStepInput(step.Name, step.Value))]),
            row.ColorTempMode is null ? null : new ColorTempInput(row.ColorTempMode, row.ColorTempPointId, row.ColorTempMin,
                row.ColorTempMax, row.ColorTempKelvinMin, row.ColorTempKelvinMax,
                [.. colorTempSteps.Select(step => new ColorTempStepInput(step.Name, step.Value, step.Kelvin))]));
    }

    /// <summary>
    /// 監控畫面使用的設備內容：與設定畫面相同的點位與解碼設定，但不含通訊位址與位址來源，操作員不需要也不該看到。
    /// </summary>
    /// <param name="only">有值時只帶這些點位（單獨放到其他頁面的點位）。</param>
    internal async Task<object> MonitoringViewAsync(EquipmentItem item, Guid[]? only, CancellationToken token)
    {
        return new
        {
            id = item.Id,
            name = item.Name,
            subsystemId = item.SubsystemId,
            pageId = item.PageId,
            icon = item.Icon,
            showBesidePlan = item.ShowBesidePlan,
            alarmTarget = item.AlarmTarget,
            alarmCameras = await AlarmCameraStore.ReadAsync(database, item.Id, token),
            runPointId = item.RunPointId,
            cardRows = await CardRowsAsync(item.Id, token, only),
            lighting = await LightingAsync(item.Id, token),
            points = (await ReadPointsAsync(item.Id, token))
                .Where(point => only is null || only.Contains(point.Id!.Value)).Select(WithoutAddresses)
        };
    }

    /// <summary>監控畫面不帶通訊位址；多位元組合改帶位元數，供畫面把組合代碼換成組合位元。</summary>
    private static PointInput WithoutAddresses(PointInput point) => point with
    {
        AddressId = null,
        Decode = point.Decode! with
        {
            BitCount = point.Decode.Mode == "bitCombo" ? point.Decode.AdditionalAddressIds!.Length + 1 : point.Decode.BitCount,
            DecimalPlacesSourceId = null,
            MultiplierSourceId = null,
            AdditionalAddressIds = null
        }
    };

    private async Task<List<PointInput>> ReadPointsAsync(Guid equipmentId, CancellationToken token)
    {
        List<EquipmentPoint> settings = await database.Set<EquipmentPoint>().AsNoTracking()
            .Where(point => point.EquipmentId == equipmentId).OrderBy(point => point.DisplayOrder).ToListAsync(token);
        Guid[] ids = [.. settings.Select(point => point.PointId)];
        Dictionary<Guid, string> names = await database.Set<Point>().AsNoTracking().Where(point => ids.Contains(point.Id))
            .ToDictionaryAsync(point => point.Id, point => point.Name, token);
        Dictionary<Guid, PointDecodingRule> rules = (await database.Set<PointDecodingConfiguration>().AsNoTracking()
                .Where(configuration => ids.Contains(configuration.PointId)).ToListAsync(token))
            .ToDictionary(configuration => configuration.PointId, configuration => configuration.ReadRule());
        ILookup<Guid, PointState> states = (await database.Set<PointState>().AsNoTracking()
            .Where(state => ids.Contains(state.PointId)).OrderBy(state => state.Code).ToListAsync(token))
            .ToLookup(state => state.PointId);
        Dictionary<Guid, PointAlarm> alarms = await database.Set<PointAlarm>().AsNoTracking()
            .Where(alarm => ids.Contains(alarm.PointId)).ToDictionaryAsync(alarm => alarm.PointId, token);
        return [.. settings.Where(point => rules.ContainsKey(point.PointId)).Select(point => View(point,
            names.GetValueOrDefault(point.PointId, ""), rules[point.PointId], states[point.PointId],
            alarms.GetValueOrDefault(point.PointId)))];
    }

    private static PointInput View(EquipmentPoint point, string name, PointDecodingRule rule, IEnumerable<PointState> states,
        PointAlarm? alarm) => new(
        point.PointId, name, rule.Sources[0], DecodeOf(rule), point.Icon, point.OffText, point.OnText, point.Unit,
        point.Writable, point.Pulse, point.FeedbackPointId, point.FeedbackTimeoutMs, point.CodeRadix,
        point.HistoryPeriodSec is null && point.HistoryChangeBy is null ? null
            : new HistoryInput(point.HistoryPeriodSec, point.HistoryChangeBy),
        [.. states.Select(state => new StateInput(state.Code, state.Text, state.Level, state.Icon, state.IconState, state.IsOn))],
        alarm is null ? null
            : new AlarmInput(alarm.Enabled, alarm.Condition, alarm.Threshold, alarm.Text, alarm.Level, alarm.ArmingSwitch),
        point.AlarmTarget);

    private static DecodeInput DecodeOf(PointDecodingRule rule) => new(
        rule.Mode switch
        {
            PointDecodingMode.Direct => "direct",
            PointDecodingMode.Analog => "analog",
            PointDecodingMode.RegisterBit => "registerBit",
            PointDecodingMode.Registers => "registers",
            PointDecodingMode.CodeMap => "codeMap",
            PointDecodingMode.BitField => "bitField",
            PointDecodingMode.BitCombo => "bitCombo",
            _ => rule.Mode.ToString()
        },
        rule.Bit, rule.Format?.ToString().ToLowerInvariant(), rule.LowWordFirst, rule.SwapBytes, rule.DecimalPlaces,
        rule.DecimalPlacesSource, rule.Multiplier, rule.MultiplierSource, rule.Invert,
        BitCount: rule.BitCount, InvalidRaw: rule.InvalidRaw, MultiplierIsPower: rule.MultiplierIsPower,
        AdditionalAddressIds: rule.Mode == PointDecodingMode.BitCombo ? [.. rule.Sources.Skip(1)] : null);

    private static PointInput Normalize(PointInput point, PointDecodingRule rule) => point with
    {
        Name = point.Name!.Trim(),
        Decode = DecodeOf(rule),
        OffText = point.OffText ?? "",
        OnText = point.OnText ?? "",
        Unit = point.Unit ?? "",
        CodeRadix = point.CodeRadix ?? 10,
        History = point.History is { PeriodSec: null, ChangeBy: null } ? null : point.History,
        States = [.. (point.States ?? []).OrderBy(state => state.Code)],
        Alarm = point.Alarm
    };

    private async Task<Evaluation> EvaluateAsync(Guid equipmentId, PublishInput input, CancellationToken token)
    {
        PointInput[] points = input.Points!;
        List<Problem> problems = [];
        List<PointInput> existing = await ReadPointsAsync(equipmentId, token);
        HashSet<Guid> existingIds = [.. existing.Select(point => point.Id!.Value)];
        HashSet<Guid> inputIds = [.. points.Where(point => point.Id is Guid id && id != Guid.Empty).Select(point => point.Id!.Value)];

        Guid[] referenced = [.. points.SelectMany(point => new[]
        {
            point.AddressId, point.Decode?.DecimalPlacesSourceId, point.Decode?.MultiplierSourceId
        }.Concat((point.Decode?.AdditionalAddressIds ?? []).Select(id => (Guid?)id))).OfType<Guid>().Distinct()];
        Dictionary<Guid, Address> addresses = await AddressesAsync(referenced, token);
        Guid[] taken = [.. await database.Set<Point>().AsNoTracking()
            .Where(point => inputIds.Contains(point.Id) && !existingIds.Contains(point.Id)).Select(point => point.Id)
            .ToListAsync(token)];

        List<Plan> plans = [];
        HashSet<Guid> seen = [];
        foreach (PointInput point in points)
        {
            List<Problem> own = ValidateFields(point, seen, taken);
            if (point.Id is not Guid id || own.Any(problem => problem.Code == "invalidPoint"))
            {
                problems.AddRange(own);
                continue;
            }

            if (point.AddressId is not Guid addressId || !addresses.TryGetValue(addressId, out Address? address))
            {
                own.Add(new Problem(id, "unknownAddress", "addressId"));
            }
            else
            {
                foreach (Guid? source in new[] { point.Decode!.DecimalPlacesSourceId, point.Decode.MultiplierSourceId })
                {
                    if (source is not Guid sourceId)
                    {
                        continue;
                    }
                    if (!addresses.TryGetValue(sourceId, out Address? scale))
                    {
                        own.Add(new Problem(id, "unknownSource", "decode"));
                    }
                    else if (BacnetObjects.ByArea(scale.Area) is not null)
                    {
                        own.Add(new Problem(id, "bacnetSource", "decode"));
                    }
                }
                Resolution resolution = ResolveRule(address, point.Decode, point.States ?? [], Finder(addresses),
                    sourceId => addresses.GetValueOrDefault(sourceId));
                own.AddRange(resolution.Problems.Select(problem => problem with { PointId = id }));
                if (point.Writable && address.Area is string area && !CanWrite(area))
                {
                    own.Add(new Problem(id, "invalidControl", "writable"));
                }
                if (resolution.Rule is not null && own.Count == 0)
                {
                    plans.Add(new Plan(point, address, resolution.Rule));
                }
            }
            problems.AddRange(own);
        }

        problems.AddRange(ValidateLinks(input, inputIds));
        problems.AddRange(await ValidateAlarmTargetsAsync(equipmentId, points, existing, token));
        problems.AddRange(await ValidateLightingAsync(equipmentId, input, token));
        List<Usage> others = await OtherUsagesAsync(equipmentId, [.. existingIds.Union(inputIds)],
            [.. plans.SelectMany(plan => plan.Rule.Sources)], token);
        problems.AddRange(FindConflicts([.. plans.Select(plan => new Planned(plan.Point.Id!.Value, plan.Point.Name!.Trim(),
            plan.Rule))], others));

        Diff diff = DiffOf(existing, plans, inputIds);
        AddressChanges changes = await AddressChangesAsync(existingIds, plans, token);
        return new Evaluation(problems, plans, existing, diff, changes);
    }

    /// <summary>只檢查改過的跳轉目標：之前指定、現在不再出現的頁面照樣保留，不擋其他修改。</summary>
    private async Task<List<Problem>> ValidateAlarmTargetsAsync(Guid equipmentId, PointInput[] points,
        List<PointInput> existing, CancellationToken token)
    {
        Dictionary<Guid, AlarmTarget?> stored = existing.ToDictionary(point => point.Id!.Value, point => point.AlarmTarget);
        PointInput[] changed = [.. points.Where(point => point.Id is Guid id && point.AlarmTarget is not null
            && point.AlarmTarget != stored.GetValueOrDefault(id))];
        if (changed.Length == 0)
        {
            return [];
        }

        EquipmentItem item = await database.Set<EquipmentItem>().AsNoTracking()
            .SingleAsync(entry => entry.Id == equipmentId, token);
        Guid[] ids = [.. points.Select(point => point.Id).OfType<Guid>()];
        List<Problem> problems = [];
        foreach (PointInput point in changed)
        {
            if (!await AlarmTargetRules.AllowsAsync(database, item, ids, point.AlarmTarget!, token))
            {
                problems.Add(new Problem(point.Id, "invalidAlarmTarget", "alarmTarget"));
            }
        }

        return problems;
    }

    private static List<Problem> ValidateFields(PointInput point, HashSet<Guid> seen, Guid[] taken)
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

    /// <summary>照明功能格：只有照明設備可設定；開關、調光與色溫須是該設備各自不同的可控制點位；方式、範圍與檔位須正確。</summary>
    private async Task<List<Problem>> ValidateLightingAsync(Guid equipmentId, PublishInput input, CancellationToken token)
    {
        List<Problem> problems = [];
        if (input.Lighting is not LightingInput lighting)
        {
            return problems;
        }

        string? subsystem = await database.Set<EquipmentItem>().AsNoTracking().Where(item => item.Id == equipmentId)
            .Select(item => item.SubsystemId).SingleOrDefaultAsync(token);
        if (subsystem != "lighting")
        {
            problems.Add(new Problem(null, "invalidLighting", "lighting"));
            return problems;
        }

        Dictionary<Guid, PointInput> byId = input.Points!.Where(point => point.Id is not null)
            .GroupBy(point => point.Id!.Value).ToDictionary(group => group.Key, group => group.First());
        bool Controllable(Guid? id) => id is Guid value && byId.TryGetValue(value, out PointInput? point) && point.Writable;
        if (lighting.SwitchPointId is not null && !Controllable(lighting.SwitchPointId))
        {
            problems.Add(new Problem(lighting.SwitchPointId, "invalidLighting", "lighting.switchPointId"));
        }
        problems.AddRange(ValidateDimmer(lighting, Controllable));
        problems.AddRange(ValidateColorTemp(lighting, Controllable));
        return problems;
    }

    private static List<Problem> ValidateDimmer(LightingInput lighting, Func<Guid?, bool> controllable)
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

    private static List<Problem> ValidateColorTemp(LightingInput lighting, Func<Guid?, bool> controllable)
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

    private static List<Problem> ValidateLinks(PublishInput input, HashSet<Guid> inputIds)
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

    private async Task<Dictionary<Guid, Address>> AddressesAsync(Guid[] ids, CancellationToken token)
    {
        IQueryable<ModbusPoint> modbus = database.Set<ModbusPoint>();
        IQueryable<BacnetPoint> bacnet = database.Set<BacnetPoint>();
        return await database.Set<Point>().AsNoTracking().Where(point => ids.Contains(point.Id) && !point.IsCalculated)
            .Select(point => new
            {
                point.Id,
                point.DeviceId,
                Modbus = modbus.Where(item => item.PointId == point.Id).Select(item => new { item.Area, item.Address })
                    .FirstOrDefault(),
                Bacnet = bacnet.Where(item => item.PointId == point.Id)
                    .Select(item => new { item.ObjectType, item.ObjectInstance }).FirstOrDefault()
            })
            .ToDictionaryAsync(item => item.Id,
                item => new Address(item.Id, item.DeviceId,
                    item.Modbus?.Area ?? (item.Bacnet is { } bound ? BacnetObjects.ByType(bound.ObjectType)?.Area : null),
                    item.Modbus?.Address ?? item.Bacnet?.ObjectInstance), token);
    }

    private AddressFinder Finder(Dictionary<Guid, Address> cache) => (deviceId, area, number) =>
    {
        Address? known = cache.Values.FirstOrDefault(item =>
            item.DeviceId == deviceId && item.Area == area && item.Number == number);
        if (known is not null)
        {
            return known;
        }

        Address? found = (from point in database.Set<Point>().AsNoTracking()
                          join modbus in database.Set<ModbusPoint>() on point.Id equals modbus.PointId
                          where point.DeviceId == deviceId && !point.IsCalculated && modbus.Area == area
                              && modbus.Address == number
                          orderby point.Id
                          select new Address(point.Id, point.DeviceId, modbus.Area, modbus.Address)).FirstOrDefault();
        if (found is not null)
        {
            cache[found.Id] = found;
        }
        return found;
    };

    private async Task<List<Usage>> OtherUsagesAsync(Guid equipmentId, Guid[] ownPointIds, Guid[] sources,
        CancellationToken token)
    {
        List<PointDecodingConfiguration> configurations = await database.Set<PointDecodingConfiguration>().AsNoTracking()
            .Where(configuration => !ownPointIds.Contains(configuration.PointId)
                && configuration.Sources.Any(source => source.Role == PointDecodingSource.Value
                    && sources.Contains(source.SourcePointId)))
            .ToListAsync(token);
        Guid[] ids = [.. configurations.Select(configuration => configuration.PointId)];
        var owners = await (from point in database.Set<Point>().AsNoTracking()
                            where ids.Contains(point.Id)
                            join setting in database.Set<EquipmentPoint>() on point.Id equals setting.PointId into settings
                            from setting in settings.DefaultIfEmpty()
                            join equipment in database.Set<EquipmentItem>() on setting.EquipmentId equals equipment.Id into items
                            from equipment in items.DefaultIfEmpty()
                            select new { point.Id, point.Name, EquipmentId = (Guid?)equipment.Id, EquipmentName = equipment.Name })
            .ToDictionaryAsync(item => item.Id, token);
        return [.. configurations.SelectMany(configuration =>
        {
            PointDecodingRule rule = configuration.ReadRule();
            var owner = owners[configuration.PointId];
            return Occupies(rule).Select(item => new Usage(item.Source, item.Bit, owner.Id, owner.Name, owner.EquipmentId,
                owner.EquipmentName));
        })];
    }

    private static Diff DiffOf(List<PointInput> existing, List<Plan> plans, HashSet<Guid> inputIds)
    {
        Dictionary<Guid, string> before = existing.ToDictionary(point => point.Id!.Value, Serialize);
        Guid[] added = [.. inputIds.Where(id => !before.ContainsKey(id))];
        Guid[] removed = [.. before.Keys.Where(id => !inputIds.Contains(id))];
        Guid[] changed = [.. plans.Where(plan => before.TryGetValue(plan.Point.Id!.Value, out string? old)
            && old != Serialize(Normalize(plan.Point, plan.Rule))).Select(plan => plan.Point.Id!.Value)];
        return new Diff(added, removed, changed);
    }

    private static string Serialize(PointInput point) => JsonSerializer.Serialize(point with
    {
        States = [.. (point.States ?? []).OrderBy(state => state.Code)],
        Placements = null
    });

    private async Task<AddressChanges> AddressChangesAsync(HashSet<Guid> existingIds, List<Plan> plans,
        CancellationToken token)
    {
        Guid[] wanted = [.. plans.SelectMany(plan => plan.Rule.SourceIds()).Distinct()];
        Guid[] old = await store.SourcesOfAsync([.. existingIds], token);
        Guid[] enabled = [.. await database.Set<Point>().AsNoTracking()
            .Where(point => wanted.Contains(point.Id) && !point.Enabled).Select(point => point.Id).ToListAsync(token)];
        Guid[] candidates = [.. old.Except(wanted)];
        Guid[] own = [.. existingIds];
        Guid[] stillUsed = [.. await database.Set<PointDecodingConfiguration>().AsNoTracking()
            .Where(configuration => !own.Contains(configuration.PointId))
            .SelectMany(configuration => configuration.Sources.Select(source => source.SourcePointId))
            .Where(source => candidates.Contains(source)).Distinct().ToListAsync(token)];
        return new AddressChanges(enabled, [.. candidates.Except(stillUsed)]);
    }

    private async Task SaveAsync(EquipmentItem item, PublishInput input, Evaluation evaluation, CancellationToken token)
    {
        Guid equipmentId = item.Id;
        HashSet<Guid> inputIds = [.. evaluation.Plans.Select(plan => plan.Point.Id!.Value)];
        Guid[] ids = [.. inputIds];
        Guid[] oldSources = await store.SourcesOfAsync([.. evaluation.Existing.Select(point => point.Id!.Value)], token);
        await store.RemovePointsAsync([.. evaluation.Diff.Removed], token);

        // 先移開顯示順序並清除實際值，避免重新排序與互相引用時暫時違反唯一索引或外鍵。
        await database.Set<EquipmentPoint>().Where(point => point.EquipmentId == equipmentId).ExecuteUpdateAsync(update => update
            .SetProperty(point => point.DisplayOrder, point => point.DisplayOrder + DisplayOrderShift)
            .SetProperty(point => point.FeedbackPointId, (Guid?)null), token);

        Dictionary<Guid, Point> stored = await database.Set<Point>().Where(point => ids.Contains(point.Id))
            .ToDictionaryAsync(point => point.Id, token);
        foreach (Plan plan in evaluation.Plans)
        {
            Point desired = new(plan.Point.Id!.Value, plan.Address.DeviceId, plan.Point.Name!.Trim(), true, true);
            if (stored.TryGetValue(desired.Id, out Point? row))
            {
                database.Entry(row).CurrentValues.SetValues(desired);
            }
            else
            {
                database.Add(desired);
            }
        }
        await database.SaveChangesAsync(token);

        Dictionary<Guid, int> revisions = await database.Set<PointDecodingConfiguration>().AsNoTracking()
            .Where(configuration => ids.Contains(configuration.PointId))
            .ToDictionaryAsync(configuration => configuration.PointId, configuration => configuration.Revision, token);
        await database.Set<PointDecodingConfiguration>().Where(configuration => ids.Contains(configuration.PointId))
            .ExecuteDeleteAsync(token);
        foreach (Plan plan in evaluation.Plans)
        {
            Guid id = plan.Point.Id!.Value;
            PointDecodingConfiguration configuration = new()
            {
                PointId = id,
                Revision = revisions.GetValueOrDefault(id) + 1,
                Definition = "{}"
            };
            configuration.WriteRule(plan.Rule);
            database.Add(configuration);
        }

        Dictionary<Guid, EquipmentPoint> settings = await database.Set<EquipmentPoint>()
            .Where(point => point.EquipmentId == equipmentId).ToDictionaryAsync(point => point.PointId, token);
        for (int index = 0; index < evaluation.Plans.Count; index++)
        {
            PointInput point = evaluation.Plans[index].Point;
            if (!settings.TryGetValue(point.Id!.Value, out EquipmentPoint? setting))
            {
                setting = new EquipmentPoint { PointId = point.Id.Value, EquipmentId = equipmentId };
                settings[setting.PointId] = setting;
                database.Add(setting);
            }
            setting.DisplayOrder = index;
            setting.Icon = point.Icon;
            setting.OffText = point.OffText ?? "";
            setting.OnText = point.OnText ?? "";
            setting.Unit = point.Unit ?? "";
            setting.Writable = point.Writable;
            setting.Pulse = point.Pulse;
            setting.FeedbackTimeoutMs = point.FeedbackTimeoutMs;
            setting.CodeRadix = point.CodeRadix ?? 10;
            setting.HistoryPeriodSec = point.History?.PeriodSec;
            setting.HistoryChangeBy = point.History?.ChangeBy;
            setting.AlarmTarget = point.AlarmTarget;
        }
        await database.SaveChangesAsync(token);
        foreach (Plan plan in evaluation.Plans)
        {
            settings[plan.Point.Id!.Value].FeedbackPointId = plan.Point.FeedbackPointId;
        }

        await database.Set<PointState>().Where(state => ids.Contains(state.PointId)).ExecuteDeleteAsync(token);
        database.AddRange(evaluation.Plans.SelectMany(plan => (plan.Point.States ?? []).Select(state => new PointState(
            plan.Point.Id!.Value, state.Code!.Value, state.Text!.Trim(), state.Level, state.Icon, state.IconState, state.IsOn))));

        Dictionary<Guid, PointAlarm> alarms = await database.Set<PointAlarm>().Where(alarm => ids.Contains(alarm.PointId))
            .ToDictionaryAsync(alarm => alarm.PointId, token);
        foreach (Plan plan in evaluation.Plans)
        {
            Guid id = plan.Point.Id!.Value;
            AlarmInput? alarm = plan.Point.Alarm;
            alarms.TryGetValue(id, out PointAlarm? row);
            if (alarm is null)
            {
                if (row is not null)
                {
                    database.Remove(row);
                }
                continue;
            }

            PointAlarm desired = new(id, alarm.Enabled, alarm.Condition!, alarm.Threshold, alarm.Text!.Trim(),
                alarm.Level!.Value, alarm.ArmingSwitch);
            if (row is null)
            {
                database.Add(desired);
            }
            else
            {
                database.Entry(row).CurrentValues.SetValues(desired);
            }
        }

        string? pageName = await database.Set<SitePage>().AsNoTracking().Where(page => page.Id == item.PageId)
            .Select(page => page.Name).SingleOrDefaultAsync(token);
        await store.SyncAlarmsAsync(ids,
            PointAlarmRules.Desired(item, pageName,
                evaluation.Plans.Where(plan => plan.Point.Alarm is not null).Select(plan => SettingsOf(plan.Point))), token);

        await database.Set<EquipmentCardCell>().Where(cell => cell.EquipmentId == equipmentId).ExecuteDeleteAsync(token);
        database.AddRange(input.CardRows!.SelectMany((row, rowIndex) => row.Select((pointId, columnIndex) =>
            new EquipmentCardCell(equipmentId, rowIndex, columnIndex, pointId))));

        await database.Set<EquipmentLighting>().Where(row => row.EquipmentId == equipmentId).ExecuteDeleteAsync(token);
        if (input.Lighting is LightingInput lighting)
        {
            DimmerInput? dimmer = lighting.Dimmer;
            ColorTempInput? colorTemp = lighting.ColorTemp;
            bool steplessTemp = colorTemp?.Mode == "stepless";
            database.Add(new EquipmentLighting
            {
                EquipmentId = equipmentId,
                SwitchPointId = lighting.SwitchPointId,
                DimmerMode = dimmer?.Mode,
                DimmerPointId = dimmer?.PointId,
                DimmerMin = dimmer?.Mode == "stepless" ? dimmer.Min : null,
                DimmerMax = dimmer?.Mode == "stepless" ? dimmer.Max : null,
                ColorTempMode = colorTemp?.Mode,
                ColorTempPointId = colorTemp?.PointId,
                ColorTempMin = steplessTemp ? colorTemp!.Min : null,
                ColorTempMax = steplessTemp ? colorTemp!.Max : null,
                ColorTempKelvinMin = steplessTemp ? colorTemp!.KelvinMin : null,
                ColorTempKelvinMax = steplessTemp ? colorTemp!.KelvinMax : null
            });
            if (dimmer?.Mode == "steps")
            {
                database.AddRange(dimmer.Steps!.Select((step, index) =>
                    new DimmerStep(equipmentId, index, (step.Name ?? "").Trim(), step.Value!.Value)));
            }
            if (colorTemp?.Mode == "steps")
            {
                database.AddRange(colorTemp.Steps!.Select((step, index) =>
                    new ColorTempStep(equipmentId, index, (step.Name ?? "").Trim(), step.Value!.Value, step.Kelvin!.Value)));
            }
        }

        item.RunPointId = input.RunPointId;
        item.Revision++;
        await database.SaveChangesAsync(token);

        Guid[] wanted = [.. evaluation.Plans.SelectMany(plan => plan.Rule.SourceIds()).Distinct()];
        await store.EnableAddressesAsync(wanted, token);
        await store.ReleaseAddressesAsync([.. oldSources.Except(wanted)], token);
    }

    private static PointAlarmRules.Settings SettingsOf(PointInput point)
    {
        AlarmInput alarm = point.Alarm!;
        return new(point.Id!.Value, alarm.Enabled, alarm.Condition!, alarm.Threshold, alarm.Text!, alarm.Level ?? 0,
            alarm.ArmingSwitch, [.. (point.States ?? []).Select(state =>
                new PointAlarmRules.State(state.Code!.Value, state.Text!, state.Level))]);
    }
}
