using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Acquisition.Decoding;

[Controller]
[Authorize(Policy = AccountsModule.Import)]
[Route("api/points")]
internal sealed class PointDecodingController(PointDecodingService decoding) : ControllerBase
{
    [HttpGet("{id:guid}/decoding")]
    public Task<IResult> GetAsync([FromRoute] Guid id, CancellationToken token)
    {
        return decoding.GetAsync(id, token).ToHttpAsync();
    }

    [HttpPost("/api/point-decoding-previews")]
    public Task<IResult> PreviewAsync([FromBody] PointDecodingRule rule, CancellationToken token)
    {
        return decoding.PreviewAsync(rule, token).ToHttpAsync();
    }

    [HttpPut("{id:guid}/decoding")]
    [AuditedOperation("point.decode")]
    public Task<IResult> SaveAsync([FromRoute] Guid id, [FromBody] PointDecodingService.Edit input, CancellationToken token)
    {
        return decoding.SaveAsync(id, input, token).ToHttpAsync();
    }
}
