using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Energy.DemandShedding;

/// <summary>讀取需量卸載設定；尚未保存的階段帶入預設值。</summary>
internal sealed class DemandSettingsReader(ScadaDbContext database)
{
    public async Task<DemandSettingsView> ReadAsync(CancellationToken token)
    {
        DemandSheddingSettings settings = await database.Set<DemandSheddingSettings>().AsNoTracking()
            .SingleOrDefaultAsync(token) ?? new();
        Dictionary<int, DemandSheddingStage> stages = await database.Set<DemandSheddingStage>().AsNoTracking()
            .ToDictionaryAsync(item => item.Stage, token);
        ILookup<int, DemandSheddingDevice> devices = (await database.Set<DemandSheddingDevice>().AsNoTracking()
                .OrderBy(item => item.Position).ToListAsync(token)).ToLookup(item => item.Stage);
        return new DemandSettingsView(settings.Revision, settings.Enabled, settings.StageCount,
            settings.SourceEquipmentId ?? settings.SourceVirtualMeterId, settings.ContractKw, settings.ThresholdKw,
            settings.DelaySec, settings.RestoreBelowKw, settings.RestoreDelaySec,
            [.. Enumerable.Range(1, DemandSettingsValidator.MaxStages).Select(number => stages.TryGetValue(number, out DemandSheddingStage? stage)
                ? new DemandStageSettings([.. devices[number].Select(item => item.EquipmentId)], stage.EstimatedKw,
                    stage.AlarmLevel, stage.AlarmText, [.. devices[number].Where(item => item.SwitchPointId is not null)
                        .Select(item => new DemandSwitchPoint(item.EquipmentId, item.SwitchPointId!.Value))])
                : new DemandStageSettings([], null, DemandSettingsValidator.DefaultStageLevels[number - 1], $"需量卸載：第 {number} 階段已卸載", []))],
            settings.SampleIntervalSec, settings.NeedsReview);
    }
}
