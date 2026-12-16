using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

[Controller]
[Route("api/control/interlocks/{id:guid}")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class EquipmentInterlockController(EquipmentInterlockSettings settings) : ControllerBase
{
    internal sealed record RuleInput(int Revision, bool Enabled, InterlockDefinition? Definition);

    [HttpGet]
    public Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        return settings.GetAsync(id, token).ToHttpAsync();
    }

    [HttpPut]
    [AuditedOperation("control.interlock-settings")]
    public Task<IResult> PutAsync([FromRoute] Guid id, [FromBody] RuleInput input, CancellationToken token)
    {
        return settings.SaveAsync(id, input.Revision, input.Enabled, input.Definition, token).ToHttpAsync();
    }
}
