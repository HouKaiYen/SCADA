using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Graphics;

[Controller]
[Route("api/graphics/{slug}/backup")]
[Authorize(Roles = AccountsModule.Administrator)]
internal sealed class GraphicPageBackupController(GraphicsApiService graphics) : ControllerBase
{
    private const int MaximumBackupBytes = 8 * 1024 * 1024;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    [HttpGet]
    [AuditedOperation("graphics.backup-export", "graphic-page")]
    public async Task<IResult> ExportAsync([FromRoute] string slug, CancellationToken cancellationToken)
    {
        GraphicsApiService.PageBackup? backup = await graphics.ExportBackupAsync(slug, cancellationToken);
        if (backup is null)
        {
            return Results.NotFound();
        }

        Response.Headers.CacheControl = "private, no-store";
        return Results.File(JsonSerializer.SerializeToUtf8Bytes(backup, Json), "application/json", $"scada-graphics-{slug}.json");
    }

    [HttpPut]
    [RequestSizeLimit(MaximumBackupBytes)]
    [AuditedOperation("graphics.backup-restore", "graphic-page")]
    public Task<IResult> RestoreAsync([FromRoute] string slug, [FromQuery] int? expectedVersion,
        [FromBody] GraphicsApiService.PageBackup backup,
        CancellationToken cancellationToken)
    {
        return graphics.RestoreBackupAsync(slug, expectedVersion, backup, cancellationToken).ToHttpAsync();
    }
}
