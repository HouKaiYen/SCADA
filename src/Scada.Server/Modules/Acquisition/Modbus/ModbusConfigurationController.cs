using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Acquisition.Modbus;

/// <summary>Modbus 連線、通訊模組與通訊位址；通訊位址不對操作員公開，讀寫都需要匯入權限。</summary>
[Controller]
[Route("api/acquisition")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class ModbusConfigurationController(
    ModbusConfigurationService configuration, ModbusReadingsService readings) : ControllerBase
{
    /// <summary>位址原始值快照：不帶參數為模組所有位址，帶 area、offset、count（≤ 4）為指定區段。</summary>
    [HttpGet("modules/{id:guid}/readings")]
    public Task<IResult> ReadingsAsync(
        [FromRoute] Guid id, [FromQuery] string? area, [FromQuery] int? offset, [FromQuery] int? count, CancellationToken token)
    {
        return readings.ReadingsAsync(id, area, offset, count, token).ToHttpAsync();
    }

    [HttpGet("connections")]
    public Task<IResult> ListAsync(CancellationToken token)
    {
        return configuration.ListAsync(token).ToHttpAsync();
    }

    [HttpPost("connections")]
    [AuditedOperation("acquisition.connection.create", "modbus-connection")]
    public Task<IResult> CreateConnectionAsync(
        [FromBody] ModbusConfigurationService.ConnectionInput input, CancellationToken token)
    {
        return configuration.CreateConnectionAsync(input, token).ToHttpAsync();
    }

    [HttpPut("connections/{id:guid}")]
    [AuditedOperation("acquisition.connection.update", "modbus-connection")]
    public Task<IResult> UpdateConnectionAsync(
        [FromRoute] Guid id, [FromBody] ModbusConfigurationService.ConnectionInput input, CancellationToken token)
    {
        return configuration.UpdateConnectionAsync(id, input, token).ToHttpAsync();
    }

    [HttpDelete("connections/{id:guid}")]
    [AuditedOperation("acquisition.connection.delete", "modbus-connection")]
    public Task<IResult> DeleteConnectionAsync([FromRoute] Guid id, CancellationToken token)
    {
        return configuration.DeleteConnectionAsync(id, token).ToHttpAsync();
    }

    [HttpPost("connections/{id:guid}/modules")]
    [AuditedOperation("acquisition.module.create", "modbus-module")]
    public Task<IResult> CreateModuleAsync(
        [FromRoute] Guid id, [FromBody] ModbusConfigurationService.ModuleInput input, CancellationToken token)
    {
        return configuration.CreateModuleAsync(id, input, token).ToHttpAsync();
    }

    [HttpPut("modules/{id:guid}")]
    [AuditedOperation("acquisition.module.update", "modbus-module")]
    public Task<IResult> UpdateModuleAsync(
        [FromRoute] Guid id, [FromBody] ModbusConfigurationService.ModuleInput input, CancellationToken token)
    {
        return configuration.UpdateModuleAsync(id, input, token).ToHttpAsync();
    }

    [HttpDelete("modules/{id:guid}")]
    [AuditedOperation("acquisition.module.delete", "modbus-module")]
    public Task<IResult> DeleteModuleAsync([FromRoute] Guid id, CancellationToken token)
    {
        return configuration.DeleteModuleAsync(id, token).ToHttpAsync();
    }

    [HttpGet("modules/{id:guid}/addresses")]
    public Task<IResult> AddressesAsync([FromRoute] Guid id, CancellationToken token)
    {
        return configuration.AddressesAsync(id, token).ToHttpAsync();
    }

    [HttpPost("modules/{id:guid}/addresses")]
    [AuditedOperation("acquisition.address.create", "modbus-address")]
    public Task<IResult> AddAddressesAsync(
        [FromRoute] Guid id, [FromBody] ModbusConfigurationService.AddressInput input, CancellationToken token)
    {
        return configuration.AddAddressesAsync(id, input, token).ToHttpAsync();
    }

    [HttpPatch("addresses/{id:guid}")]
    [AuditedOperation("acquisition.address.update", "modbus-address")]
    public Task<IResult> UpdateAddressNoteAsync(
        [FromRoute] Guid id, [FromBody] ModbusConfigurationService.NoteInput input, CancellationToken token)
    {
        return configuration.UpdateAddressNoteAsync(id, input, token).ToHttpAsync();
    }

    [HttpDelete("addresses/{id:guid}")]
    [AuditedOperation("acquisition.address.delete", "modbus-address")]
    public Task<IResult> DeleteAddressAsync([FromRoute] Guid id, CancellationToken token)
    {
        return configuration.DeleteAddressAsync(id, token).ToHttpAsync();
    }
}
