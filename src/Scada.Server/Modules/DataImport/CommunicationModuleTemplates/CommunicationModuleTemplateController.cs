using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.DataImport.CommunicationModuleTemplates;

[Controller]
[Authorize(Policy = AccountsModule.Import)]
[Route("api/communication-module-templates")]
internal sealed class CommunicationModuleTemplateController(CommunicationModuleTemplateService templates) : ControllerBase
{
    [HttpGet]
    public Task<CommunicationModuleTemplateView[]> ListAsync(CancellationToken token)
    {
        return templates.ListAsync(token);
    }

    [HttpPut("{id:guid}")]
    [RequestSizeLimit(1_000_000)]
    [AuditedOperation("communication-module-template.save")]
    [ProducesResponseType<CommunicationModuleTemplateView>(StatusCodes.Status200OK)]
    public Task<IResult> SaveAsync([FromRoute] Guid id, [FromBody] CommunicationModuleTemplateInput input, CancellationToken token)
    {
        return templates.SaveAsync(id, input, token).ToHttpAsync();
    }

    [HttpDelete("{id:guid}")]
    [AuditedOperation("communication-module-template.delete")]
    public Task<IResult> DeleteAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return templates.DeleteAsync(id, revision, token).ToHttpAsync();
    }
}
