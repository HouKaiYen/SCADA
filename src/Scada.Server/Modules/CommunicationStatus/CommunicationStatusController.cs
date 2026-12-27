using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.CommunicationStatus;

/// <summary>通訊狀態：任何已登入者可讀；停用與恢復連線、模組或 BACnet 設備需要控制權限。</summary>
[Controller]
[Route("api/communication-status")]
[Authorize]
internal sealed class CommunicationStatusController(CommunicationStatusService status) : ControllerBase
{
    internal sealed record EnabledRequest(bool? Enabled);

    [HttpGet]
    [AllowViewing]
    public Task<IResult> ListAsync(CancellationToken token)
    {
        return status.ListAsync(token).ToHttpAsync();
    }

    [HttpPatch("connections/{id:guid}")]
    [Authorize(Policy = AccountsModule.Control)]
    [AuditedOperation("acquisition.connection.availability", "modbus-connection")]
    public Task<IResult> SetConnectionEnabledAsync([FromRoute] Guid id, [FromBody] EnabledRequest body,
        CancellationToken token)
    {
        if (body.Enabled is not { } enabled)
        {
            return Task.FromResult(Results.BadRequest());
        }

        HttpContext.Items[AuditedOperationAttribute.RuntimeOperationKey] =
            enabled ? "acquisition.connection.enable" : "acquisition.connection.disable";
        return status.SetConnectionEnabledAsync(id, enabled, token).ToHttpAsync();
    }

    [HttpPatch("modules/{id:guid}")]
    [Authorize(Policy = AccountsModule.Control)]
    [AuditedOperation("acquisition.module.availability", "modbus-module")]
    public Task<IResult> SetModuleEnabledAsync([FromRoute] Guid id, [FromBody] EnabledRequest body,
        CancellationToken token)
    {
        if (body.Enabled is not { } enabled)
        {
            return Task.FromResult(Results.BadRequest());
        }

        HttpContext.Items[AuditedOperationAttribute.RuntimeOperationKey] =
            enabled ? "acquisition.module.enable" : "acquisition.module.disable";
        return status.SetModuleEnabledAsync(id, enabled, token).ToHttpAsync();
    }
    [HttpPatch("bacnet-devices/{id:guid}")]
    [Authorize(Policy = AccountsModule.Control)]
    [AuditedOperation("acquisition.bacnetDevice.availability", "bacnet-device")]
    public Task<IResult> SetBacnetDeviceEnabledAsync([FromRoute] Guid id, [FromBody] EnabledRequest body,
        CancellationToken token)
    {
        if (body.Enabled is not { } enabled)
        {
            return Task.FromResult(Results.BadRequest());
        }

        HttpContext.Items[AuditedOperationAttribute.RuntimeOperationKey] =
            enabled ? "acquisition.bacnetDevice.enable" : "acquisition.bacnetDevice.disable";
        return status.SetBacnetDeviceEnabledAsync(id, enabled, token).ToHttpAsync();
    }
}
