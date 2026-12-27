using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.ConfigVersions.ProjectFiles;
using Scada.Server.Modules.ConfigVersions.Versions;

namespace Scada.Server.Modules.ConfigVersions;

/// <summary>工程設定版本：只有工程人員可以查看、儲存、退回與刪除。</summary>
[Controller]
[Route("api/config")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class ConfigVersionController(ConfigVersionService versions,
    ProjectFile projects) : ControllerBase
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
        return versions.CreateAsync(input, User.Identity!.Name!, RecordTarget, token).ToHttpAsync();
    }

    [HttpDelete("versions/{id:guid}")]
    [AuditedOperation("config.version.delete", "config-version")]
    public Task<IResult> DeleteAsync([FromRoute] Guid id, CancellationToken token)
    {
        return versions.DeleteAsync(id, token).ToHttpAsync();
    }

    /// <summary>把版本連同平面圖存成專案檔下載。</summary>
    [HttpGet("versions/{id:guid}/file")]
    [AuditedOperation("config.version.export", "config-version")]
    public async Task<IResult> ExportAsync([FromRoute] Guid id, CancellationToken token)
    {
        return await projects.WriteAsync(id, null, token) is { } project
            ? Results.File(project.File, "application/zip", project.Name)
            : Results.NotFound();
    }

    /// <summary>匯出含攝影機密碼的專案檔，攝影機密碼以輸入的專案檔密碼加密。</summary>
    [HttpPost("versions/{id:guid}/file-exports")]
    [AuditedOperation("config.version.export", "config-version")]
    public async Task<IResult> ExportWithPasswordsAsync([FromRoute] Guid id, [FromBody] ProjectFile.ExportInput input,
        CancellationToken token)
    {
        if (await projects.ValidateAsync(id, input.Password, token) is not { } failure)
        {
            return Results.NotFound();
        }

        return failure.HasErrors ? await Task.FromResult(OperationResult.Rejected(failure)).ToHttpAsync()
            : await projects.WriteAsync(id, input.Password, token) is { } project
            ? Results.File(project.File, "application/zip", project.Name)
            : Results.NotFound();
    }

    /// <summary>把專案檔匯入成一個版本，不影響目前的設定。</summary>
    [HttpPost("version-imports")]
    [AuditedOperation("config.version.import", "config-version")]
    [RequestSizeLimit(ProjectFile.MaxBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = ProjectFile.MaxBytes)]
    public async Task<IResult> ImportAsync(IFormFile? file, [FromForm] string? password,
        [FromForm] bool withoutPasswords, CancellationToken token)
    {
        await using Stream? stream = file?.OpenReadStream();
        return await versions.ImportAsync(new(stream, password, withoutPasswords), User.Identity!.Name!, RecordTarget, token).ToHttpAsync();
    }

    /// <summary>整份退回到指定的版本；成功時回傳退回前自動儲存的版本。</summary>
    [HttpPost("restorations")]
    [AuditedOperation("config.restore", "config-version")]
    public Task<IResult> RestoreAsync([FromBody] ConfigVersionService.RestorationInput input, CancellationToken token)
    {
        if (input.VersionId is { } version)
        {
            RecordTarget(version);
        }

        return versions.RestoreAsync(input, User.Identity!.Name!, token).ToHttpAsync();
    }

    private void RecordTarget(Guid version) => HttpContext.Items[AuditedOperationAttribute.TargetKey] = version;
}
