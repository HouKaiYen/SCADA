using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Communication.Bacnet;

/// <summary>BACnet/IP 設備與物件；與 Modbus 設定相同，讀寫都需要匯入權限。</summary>
[Controller]
[Route("api/acquisition")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class BacnetConfigurationController(
    BacnetConfigurationService configuration, BacnetObjectService objects,
    BacnetReadingsService readings) : ControllerBase
{
    [HttpGet("bacnet-devices")]
    public Task<IResult> ListAsync(CancellationToken token)
    {
        return configuration.ListAsync(token).ToHttpAsync();
    }

    [HttpPost("bacnet-devices")]
    [AuditedOperation("acquisition.bacnetDevice.create", "bacnet-device")]
    public Task<IResult> CreateDeviceAsync(
        [FromBody] BacnetConfigurationService.DeviceInput input, CancellationToken token)
    {
        return configuration.CreateDeviceAsync(input, token).ToHttpAsync();
    }

    [HttpPut("bacnet-devices/{id:guid}")]
    [AuditedOperation("acquisition.bacnetDevice.update", "bacnet-device")]
    public Task<IResult> UpdateDeviceAsync(
        [FromRoute] Guid id, [FromBody] BacnetConfigurationService.DeviceInput input, CancellationToken token)
    {
        return configuration.UpdateDeviceAsync(id, input, token).ToHttpAsync();
    }

    [HttpDelete("bacnet-devices/{id:guid}")]
    [AuditedOperation("acquisition.bacnetDevice.delete", "bacnet-device")]
    public Task<IResult> DeleteDeviceAsync([FromRoute] Guid id, CancellationToken token)
    {
        return configuration.DeleteDeviceAsync(id, token).ToHttpAsync();
    }

    /// <summary>設備所有物件目前的讀值快照。</summary>
    [HttpGet("bacnet-devices/{id:guid}/readings")]
    public Task<IResult> ReadingsAsync([FromRoute] Guid id, CancellationToken token)
    {
        return readings.ReadingsAsync(id, token).ToHttpAsync();
    }

    [HttpGet("bacnet-devices/{id:guid}/objects")]
    public Task<IResult> ObjectsAsync([FromRoute] Guid id, CancellationToken token)
    {
        return objects.ObjectsAsync(id, token).ToHttpAsync();
    }

    /// <summary>一次新增最多 500 個物件；同設備已有的物件略過並回報數量。</summary>
    [HttpPost("bacnet-devices/{id:guid}/objects")]
    [AuditedOperation("acquisition.bacnetObject.create", "bacnet-object")]
    public Task<IResult> AddObjectsAsync(
        [FromRoute] Guid id, [FromBody] BacnetConfigurationService.ObjectsInput input, CancellationToken token)
    {
        return objects.AddObjectsAsync(id, input, token).ToHttpAsync();
    }

    [HttpPatch("bacnet-objects/{id:guid}")]
    [AuditedOperation("acquisition.bacnetObject.update", "bacnet-object")]
    public Task<IResult> UpdateObjectNoteAsync(
        [FromRoute] Guid id, [FromBody] BacnetConfigurationService.NoteInput input, CancellationToken token)
    {
        return objects.UpdateObjectNoteAsync(id, input, token).ToHttpAsync();
    }

    [HttpDelete("bacnet-objects/{id:guid}")]
    [AuditedOperation("acquisition.bacnetObject.delete", "bacnet-object")]
    public Task<IResult> DeleteObjectAsync([FromRoute] Guid id, CancellationToken token)
    {
        return objects.DeleteObjectAsync(id, token).ToHttpAsync();
    }
}
