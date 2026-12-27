using Scada.Server.Modules.Equipment.AlarmSettings;
using Scada.Server.Modules.Equipment.PointSettings;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Equipment;

/// <summary>一台設備的功能格、照明功能格與點位內容。</summary>
internal sealed record EquipmentContent(Guid[][] CardRows, LightingInput? Lighting, List<PointInput> Points);

/// <summary>讀取設備的點位內容；多台設備一起查，查詢次數不隨設備數增加。</summary>
internal sealed class EquipmentContentReader(ScadaDbContext database)
{
    public async Task<EquipmentContent> ReadAsync(Guid equipmentId, CancellationToken token) =>
        (await ReadAsync([equipmentId], token))[equipmentId];

    public async Task<IReadOnlyDictionary<Guid, EquipmentContent>> ReadAsync(Guid[] equipmentIds, CancellationToken token)
    {
        ILookup<Guid, EquipmentCardCell> cells = (await database.Set<EquipmentCardCell>().AsNoTracking()
            .Where(cell => equipmentIds.Contains(cell.EquipmentId)).ToListAsync(token)).ToLookup(cell => cell.EquipmentId);
        Dictionary<Guid, LightingInput> lighting = await LightingAsync(equipmentIds, token);
        ILookup<Guid, PointInput> points = await PointsAsync(equipmentIds, token);
        return equipmentIds.ToDictionary(id => id, id => new EquipmentContent(
            [.. cells[id].GroupBy(cell => cell.RowIndex).OrderBy(row => row.Key)
                .Select(row => row.OrderBy(cell => cell.ColumnIndex).Select(cell => cell.PointId).ToArray())],
            lighting.GetValueOrDefault(id), [.. points[id]]));
    }

    /// <summary>照明功能格的內容；沒有設定（沒有資料列）的設備不在結果中。</summary>
    private async Task<Dictionary<Guid, LightingInput>> LightingAsync(Guid[] equipmentIds, CancellationToken token)
    {
        List<EquipmentLighting> rows = await database.Set<EquipmentLighting>().AsNoTracking()
            .Where(entry => equipmentIds.Contains(entry.EquipmentId)).ToListAsync(token);
        if (rows.Count == 0)
        {
            return [];
        }

        ILookup<Guid, DimmerStep> steps = (await database.Set<DimmerStep>().AsNoTracking()
            .Where(step => equipmentIds.Contains(step.EquipmentId)).OrderBy(step => step.StepOrder).ToListAsync(token))
            .ToLookup(step => step.EquipmentId);
        ILookup<Guid, ColorTempStep> colorTempSteps = (await database.Set<ColorTempStep>().AsNoTracking()
            .Where(step => equipmentIds.Contains(step.EquipmentId)).OrderBy(step => step.StepOrder).ToListAsync(token))
            .ToLookup(step => step.EquipmentId);
        return rows.ToDictionary(row => row.EquipmentId, row => new LightingInput(row.SwitchPointId,
            row.DimmerMode is null ? null : new DimmerInput(row.DimmerMode, row.DimmerPointId, row.DimmerMin, row.DimmerMax,
                [.. steps[row.EquipmentId].Select(step => new DimmerStepInput(step.Name, step.Value))]),
            row.ColorTempMode is null ? null : new ColorTempInput(row.ColorTempMode, row.ColorTempPointId, row.ColorTempMin,
                row.ColorTempMax, row.ColorTempKelvinMin, row.ColorTempKelvinMax,
                [.. colorTempSteps[row.EquipmentId].Select(step => new ColorTempStepInput(step.Name, step.Value, step.Kelvin))])));
    }

    private async Task<ILookup<Guid, PointInput>> PointsAsync(Guid[] equipmentIds, CancellationToken token)
    {
        List<EquipmentPoint> settings = await database.Set<EquipmentPoint>().AsNoTracking()
            .Where(point => equipmentIds.Contains(point.EquipmentId)).OrderBy(point => point.DisplayOrder).ToListAsync(token);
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
        return settings.Where(point => rules.ContainsKey(point.PointId)).ToLookup(point => point.EquipmentId, point => View(point,
            names.GetValueOrDefault(point.PointId, ""), rules[point.PointId], states[point.PointId],
            alarms.GetValueOrDefault(point.PointId)));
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
}
