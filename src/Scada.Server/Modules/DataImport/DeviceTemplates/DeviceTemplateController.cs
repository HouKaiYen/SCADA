using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.DataImport.DeviceTemplates;

/// <summary>工程人員自製的設備設定檔；內建的設定檔在網頁程式內，不經過這裡。</summary>
[Controller]
[Authorize(Policy = AccountsModule.Import)]
[Route("api/device-templates")]
internal sealed class DeviceTemplateController(DeviceTemplateService templates) : ControllerBase
{
    [HttpGet]
    public async Task<DeviceTemplateView[]> ListAsync(CancellationToken token)
    {
        return await templates.ListAsync(token);
    }

    [HttpPut("{id:guid}")]
    [RequestSizeLimit(1_000_000)]
    [AuditedOperation("device-template.save")]
    [ProducesResponseType<DeviceTemplateView>(StatusCodes.Status200OK)]
    public Task<IResult> SaveAsync([FromRoute] Guid id, [FromBody] DeviceTemplateInput input, CancellationToken token)
    {
        return templates.SaveAsync(id, input, token).ToHttpAsync();
    }

    [HttpDelete("{id:guid}")]
    [AuditedOperation("device-template.delete")]
    public Task<IResult> DeleteAsync([FromRoute] Guid id, [FromQuery] int revision, CancellationToken token)
    {
        return templates.DeleteAsync(id, revision, token).ToHttpAsync();
    }
}
