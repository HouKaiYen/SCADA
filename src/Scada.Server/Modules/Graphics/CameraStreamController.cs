using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Scada.Server.Modules.Graphics;

[Controller]
[Route("api/cameras")]
[Authorize(Policy = CameraStream.ViewPolicy)]
internal sealed class CameraStreamController(IConfiguration configuration, IHttpClientFactory clients) : ControllerBase
{
    [HttpGet("{camera}/{asset}")]
    public Task StreamAsync([FromRoute] string camera, [FromRoute] string asset, CancellationToken cancellationToken)
    {
        return CameraStream.RelayAsync(camera, asset, configuration, clients, HttpContext, cancellationToken);
    }
}
