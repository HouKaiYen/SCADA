using Scada.Server.Modules.Screens.Diagnostics;
using Scada.Server.Modules.Screens.Overview;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication.Bacnet;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Screens.Resolvers;

/// <summary>監控總覽 <c>overview</c>：不推點位，改推依帳號過濾的狀態彙總，所以任何登入帳號都能訂閱。</summary>
internal sealed class OverviewScreenResolver : IScreenResolver
{
    public bool Handles(string screen) => screen == OverviewService.Screen;

    public Task<bool> CanViewAsync(ClaimsPrincipal principal, string screen, CancellationToken token) => Task.FromResult(true);

    public Task<Guid[]?> PointsAsync(string screen, string[]? only, CancellationToken token) => Task.FromResult<Guid[]?>([]);
}

/// <summary>診斷訂閱限工程角色；不含任何點位，位址原始值由 <c>ModuleReadingsChanged</c> 另行推送。</summary>
internal sealed class DiagnosticScreenResolver(ScadaDbContext database) : IScreenResolver
{
    public bool Handles(string screen) => DiagnosticScreen.IsDiagnostic(screen);

    public Task<bool> CanViewAsync(ClaimsPrincipal principal, string screen, CancellationToken token) =>
        Task.FromResult(principal.IsInRole(AccountsModule.Engineer));

    public async Task<Guid[]?> PointsAsync(string screen, string[]? only, CancellationToken token)
    {
        if (DiagnosticScreen.Modules(screen) is not { } modules)
        {
            return null;
        }

        int existing = await database.Set<ModbusDevice>().CountAsync(device => modules.Contains(device.DeviceId), token)
            + await database.Set<BacnetDevice>().CountAsync(device => modules.Contains(device.DeviceId), token);
        return existing == modules.Count ? [] : null;
    }
}
