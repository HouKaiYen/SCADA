using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Alarms.Reactions;

[Controller]
[Route("api/alarm-reactions")]
internal sealed class AlarmReactionsController(AlarmReactionService reactions) : ControllerBase
{
    [HttpGet]
    [AllowViewing]
    [AllowVisitor]
    [Authorize]
    public Task<IResult> GetAsync(CancellationToken token)
    {
        return reactions.GetAsync(token).ToHttpAsync();
    }

    [HttpPut]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("alarm.reactions.save", "alarm-reactions")]
    public Task<IResult> SaveAsync([FromBody] AlarmReactionService.Edit input, CancellationToken token)
    {
        return reactions.SaveAsync(input, token).ToHttpAsync();
    }
}
