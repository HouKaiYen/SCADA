using System.Text;
using System.Xml;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.VisualBasic.FileIO;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Points;

[Controller]
[Authorize(Policy = AccountsModule.Import)]
[Route("api/points/binding-import")]
[RequestSizeLimit(1_100_000)]
internal sealed class PointBindingImportController(PointBindingService bindings, ProtocolPointBindings protocols) : ControllerBase
{
    [HttpPost("preview")]
    public Task<IResult> PreviewAsync([FromForm] IFormFile file, [FromQuery] string? protocol, CancellationToken token)
    {
        return ImportAsync(file, protocol, null, token);
    }

    [HttpPost("publish")]
    [AuditedOperation("point.binding-import", "point-bindings")]
    public Task<IResult> PublishAsync([FromForm] IFormFile file, [FromQuery] string? protocol, CancellationToken token)
    {
        return ImportAsync(file, protocol, User.Identity!.Name!, token);
    }

    private async Task<IResult> ImportAsync(IFormFile file, string? protocol, string? actor, CancellationToken token)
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
        OperationResult result = protocol is "modbus" or "bacnet"
            ? await protocols.ImportAsync(protocol, rows, actor, token)
            : await bindings.ImportAsync(rows, actor, token);
        return result.Status == OperationStatus.Conflict ? Results.Conflict(result.Data) : Results.Ok(result.Data);
    }
}
