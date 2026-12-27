using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EditLocks;

namespace Scada.Server.Modules.Acquisition.PointTable;

[Controller]
[Authorize(Policy = AccountsModule.Import)]
[Route("api/equipment")]
internal sealed class PointTableController(PointTableService table, PointTableExportReader export, PointTableImports imports) : ControllerBase
{
    private const int MaxFileBytes = 4_000_000;

    internal sealed record ImportPatch(string? Status);

    /// <summary>下載目前全部設備點位的點表（Excel），也是匯入的填寫格式。</summary>
    [HttpGet("point-table")]
    public async Task<IResult> DownloadAsync(CancellationToken token)
    {
        byte[] workbook = await export.DownloadAsync(token);
        return Results.File(workbook, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "點表.xlsx");
    }

    /// <summary>試跑並列出將新增、修改的內容與全部問題，不寫入資料。</summary>
    [HttpPost("point-table-imports")]
    [RequestSizeLimit(MaxFileBytes + 10_000)]
    public async Task<IResult> CreateAsync([FromForm] IFormFile file, CancellationToken token)
    {
        if (file.Length is < 1 or > MaxFileBytes)
        {
            return Results.BadRequest();
        }

        using MemoryStream source = new((int)file.Length);
        await file.CopyToAsync(source, token);
        source.Position = 0;
        PointTableFile content = PointTableFile.Read(source, Path.GetExtension(file.FileName).ToLowerInvariant());
        PointTableImportView preview = await imports.CreateAsync(content, token);
        return Results.Created($"/api/equipment/point-table-imports/{preview.Id}", preview);
    }

    [HttpPatch("point-table-imports/{id:guid}")]
    [AuditedOperation("equipment.point-table-import", "point-table-imports")]
    public async Task<IResult> ApplyAsync(Guid id, [FromBody] ImportPatch patch, CancellationToken token)
    {
        if (patch.Status != "applied")
        {
            return Results.BadRequest();
        }

        OperationResult result = await imports.ApplyAsync(id, User.Identity!.Name!, Request.ClientOf(), token);
        if (result.Data is PointTableImportView view)
        {
            HttpContext.Items[AuditedOperationAttribute.SummaryKey] = $"匯入點表：新增 {view.Equipment.Count(item => item.Added)} 台設備、"
                + $"{view.Equipment.Sum(item => item.Points.Count(point => point.Added))} 個點位，修改 "
                + $"{view.Equipment.Sum(item => item.Points.Count(point => !point.Added))} 個點位";
        }
        return await Task.FromResult(result).ToHttpAsync();
    }
}
