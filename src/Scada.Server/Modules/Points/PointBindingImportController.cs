using System.Text;
using System.Text.Json.Nodes;
using System.Xml;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.VisualBasic.FileIO;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Points;

[Controller]
[Authorize(Policy = AccountsModule.Import)]
[Route("api/point-binding-imports")]
internal sealed class PointBindingImportController(PointBindingImports imports) : ControllerBase
{
    internal sealed record ImportPatch(string? Status);

    [HttpPost]
    [RequestSizeLimit(1_100_000)]
    public async Task<IResult> CreateAsync([FromForm] IFormFile file, [FromQuery] string? protocol, CancellationToken token)
    {
        if (file.Length is < 1 or > 1_048_576 || protocol is not (null or "simulation" or "modbus" or "bacnet"))
        {
            return Results.BadRequest();
        }

        IReadOnlyList<PointBindingImport.Row> rows;
        try
        {
            using MemoryStream source = new((int)file.Length);
            await file.CopyToAsync(source, token);
            source.Position = 0;
            rows = PointBindingImport.Read(source, Path.GetExtension(file.FileName).ToLowerInvariant());
        }
        catch (Exception error) when (error is InvalidDataException or XmlException or DecoderFallbackException or MalformedLineException)
        {
            return Results.BadRequest();
        }

        OperationResult created = await imports.CreateAsync(protocol, rows, token);
        string id = ((JsonObject)created.Data!)["id"]!.GetValue<string>();
        return Results.Created("/api/point-binding-imports/" + id, created.Data);
    }

    [HttpPatch("{id:guid}")]
    [AuditedOperation("point.binding-import", "point-bindings")]
    public async Task<IResult> ApplyAsync(Guid id, [FromBody] ImportPatch patch, CancellationToken token)
    {
        if (patch.Status != "applied")
        {
            return Results.BadRequest();
        }

        OperationResult result = await imports.ApplyAsync(id, User.Identity!.Name!, token);
        return result is { Status: OperationStatus.Conflict, Data: JsonObject report }
            ? Results.Json(report, statusCode: StatusCodes.Status409Conflict)
            : await Task.FromResult(result).ToHttpAsync();
    }
}
