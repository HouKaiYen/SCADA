using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Energy.Meters;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Energy;

/// <summary>能源管理的查看端點：需能源子系統的查看權限，訪客僅在該子系統開放時可看。</summary>
internal abstract class EnergyViewController(RoleAccess access) : ControllerBase
{
    protected async Task<IResult> ViewAsync(Func<Task<IResult>> read, CancellationToken token)
    {
        return await access.CanOnSubsystemAsync(User, MeterCatalog.Subsystem, RoleActions.View, token)
            ? await read()
            : Results.StatusCode(StatusCodes.Status403Forbidden);
    }
}
