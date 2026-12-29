using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Equipment.PointSettings;

/// <summary>照明功能格與資料列之間的轉換；沒有設定時不存資料列、讀出為空值。</summary>
internal static class EquipmentLightingStore
{
    /// <summary>原有的資料列立即刪除；新的內容只加入追蹤，呼叫端要在同一交易內儲存。</summary>
    public static async Task ReplaceAsync(ScadaDbContext database, Guid equipmentId, LightingInput? input,
        CancellationToken token)
    {
        await database.Set<EquipmentLighting>().Where(row => row.EquipmentId == equipmentId).ExecuteDeleteAsync(token);
        if (input is { } lighting)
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
    }

    /// <summary>照明功能格的內容；沒有設定（沒有資料列）的設備不在結果中。</summary>
    public static async Task<Dictionary<Guid, LightingInput>> LoadAsync(ScadaDbContext database, Guid[] equipmentIds,
        CancellationToken token)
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
}
