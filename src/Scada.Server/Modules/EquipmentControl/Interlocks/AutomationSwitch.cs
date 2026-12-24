using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>連動總開關：暫停時所有規則都不執行；恢復後以當下結果為起始狀態，不補做。</summary>
internal sealed class AutomationSwitch(ScadaDbContext database, TimeProvider clock)
{
    internal sealed record Input(bool? Paused);
    internal sealed record State(bool Paused, string? UpdatedBy, DateTimeOffset? UpdatedAt);

    public async Task<State> GetAsync(CancellationToken token)
    {
        AutomationSetting? setting = await database.Set<AutomationSetting>().AsNoTracking().SingleOrDefaultAsync(token);
        return new(setting?.Paused ?? false, setting?.UpdatedBy, setting?.UpdatedAt);
    }

    public async Task<State> SetAsync(bool paused, string actor, CancellationToken token)
    {
        AutomationSetting? setting = await database.Set<AutomationSetting>().SingleOrDefaultAsync(token);
        if (setting is null)
        {
            setting = new AutomationSetting();
            database.Add(setting);
        }

        if (setting.Paused != paused || setting.UpdatedBy is null)
        {
            setting.Paused = paused;
            setting.UpdatedBy = actor;
            setting.UpdatedAt = clock.GetUtcNow();
            await database.SaveChangesAsync(token);
        }

        return new(setting.Paused, setting.UpdatedBy, setting.UpdatedAt);
    }
}
