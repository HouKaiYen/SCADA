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
internal sealed class PointBindingImportController(PointBindingService bindings) : ControllerBase
{
    [HttpPost("preview")]
    public Task<IResult> PreviewAsync([FromForm] IFormFile file, CancellationToken token)
    {
        return ImportAsync(file, null, token);
    }

    [HttpPost("publish")]
    [AuditedOperation("point.binding-import", "point-bindings")]
    public Task<IResult> PublishAsync([FromForm] IFormFile file, CancellationToken token)
    {
        return ImportAsync(file, User.Identity!.Name!, token);
    }

    private async Task<IResult> ImportAsync(IFormFile file, string? actor, CancellationToken token)
    {
        if (file.Length is < 1 or > 1_048_576)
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
        OperationResult result = await bindings.ImportAsync(rows, actor, token);
        return result.Status == OperationStatus.Conflict ? Results.Conflict(result.Data) : Results.Ok(result.Data);
    }
}
