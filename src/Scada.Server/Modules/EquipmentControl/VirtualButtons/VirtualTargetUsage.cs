using Scada.Server.Modules.DataImport.PointTable;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Modules.EquipmentControl.VirtualButtons;

/// <summary>正在使用按鍵或群組的連動（interlock）或排程（schedule）。</summary>
internal sealed record VirtualTargetUser(string Kind, Guid Id, string Name);

/// <summary>按鍵與群組被哪些連動、排程選用（草稿與已發布版本都算）。</summary>
internal static class VirtualTargetUsage
{
    /// <summary>
    /// 在刪除交易內呼叫：先鎖住連動與排程，避免查完之後才新增引用。
    /// </summary>
    public static async Task<VirtualTargetUser[]> LockAndReadAsync(ScadaDbContext database, IConfiguration configuration,
        string kind, Guid id, CancellationToken token)
    {
        await database.Database.ExecuteSqlRawAsync(
            "LOCK TABLE scada_equipment_interlock_rules, scada_managed_schedules IN SHARE MODE", token);
        string target = kind == VirtualTargets.ButtonKind ? VirtualTargets.Button(id) : VirtualTargets.Group(id);
        string node = JsonSerializer.Serialize(new { nodes = new[] { new { config = new { pointId = target } } } });
        List<VirtualTargetUser> users = [.. (await database.Set<EquipmentInterlockRule>().AsNoTracking()
                .Where(rule => (rule.DefinitionJson != null && EF.Functions.JsonContains(rule.DefinitionJson, node))
                    || (rule.DraftJson != null && EF.Functions.JsonContains(rule.DraftJson, node)))
                .OrderBy(rule => rule.Name).Select(rule => new { rule.Id, rule.Name }).ToListAsync(token))
            .Select(rule => new VirtualTargetUser("interlock", rule.Id, rule.Name))];
        string scheduled = JsonSerializer.Serialize(new { targets = new[] { new { kind, pointId = id } } });
        users.AddRange((await database.Set<ManagedSchedule>().AsNoTracking()
                .Where(item => EF.Functions.JsonContains(item.Draft, scheduled)
                    || (item.Published != null && EF.Functions.JsonContains(item.Published, scheduled)))
                .ToListAsync(token))
            .Select(item => new VirtualTargetUser("schedule", item.Id,
                ScheduleService.DisplayName(item.Id, ScheduleService.Read(item.Published ?? item.Draft, configuration)!))));
        return [.. users];
    }
}
