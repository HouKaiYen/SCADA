using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.DataImport.DeviceImport;

[Controller]
[Authorize(Policy = AccountsModule.Import)]
[Route("api/acquisition/device-imports")]
internal sealed class DeviceImportController(DeviceImportService imports) : ControllerBase
{
    internal sealed record ImportPatch(string? Status);

    /// <summary>試跑並回報全部問題，不寫入資料。</summary>
    [HttpPost]
    [RequestSizeLimit(4_000_000)]
    public async Task<IResult> CreateAsync([FromBody] DeviceImportInput input, CancellationToken token)
    {
        DeviceImportView preview = await imports.CreateAsync(input, token);
        return Results.Created($"/api/acquisition/device-imports/{preview.Id}", preview);
    }

    [HttpPatch("{id:guid}")]
    [AuditedOperation("acquisition.device-import", "device-imports")]
    public async Task<IResult> ApplyAsync(Guid id, [FromBody] ImportPatch patch, CancellationToken token)
    {
        if (patch.Status != "applied")
        {
            return Results.BadRequest();
        }

        OperationResult result = await imports.ApplyAsync(id, token);
        if (result.Data is DeviceImportView view)
        {
            HttpContext.Items[AuditedOperationAttribute.SummaryKey] = view.Summary.Equipment == 0
                ? "建立通訊模組與位址"
                : $"匯入 {view.Summary.Equipment} 台設備、{view.Summary.Points} 個點位";
        }

        return await Task.FromResult(result).ToHttpAsync();
    }
}
