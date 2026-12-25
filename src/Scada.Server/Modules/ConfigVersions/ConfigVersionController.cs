using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.ConfigVersions;

/// <summary>工程設定版本：只有工程人員可以查看、儲存、退回與刪除。</summary>
[Controller]
[Route("api/config")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class ConfigVersionController(ConfigVersionService versions) : ControllerBase
{
    [HttpGet("versions")]
    public Task<IResult> ListAsync(CancellationToken token)
    {
        return versions.ListAsync(token).ToHttpAsync();
    }

    [HttpPost("versions")]
    [AuditedOperation("config.version.create", "config-version")]
    public Task<IResult> CreateAsync([FromBody] ConfigVersionService.VersionInput input, CancellationToken token)
    {
        return versions.CreateAsync(input, User.Identity!.Name!, token).ToHttpAsync();
    }

    [HttpDelete("versions/{id:guid}")]
    [AuditedOperation("config.version.delete", "config-version")]
    public Task<IResult> DeleteAsync([FromRoute] Guid id, CancellationToken token)
    {
        return versions.DeleteAsync(id, token).ToHttpAsync();
    }

    /// <summary>整份退回到指定的版本；成功時回傳退回前自動儲存的版本。</summary>
    [HttpPost("restorations")]
    [AuditedOperation("config.restore", "config-version")]
    public Task<IResult> RestoreAsync([FromBody] ConfigVersionService.RestorationInput input, CancellationToken token)
    {
        return versions.RestoreAsync(input, User.Identity!.Name!, token).ToHttpAsync();
    }
}
