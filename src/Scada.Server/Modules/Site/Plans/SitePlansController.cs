using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Site.Plans;

[Controller]
[Route("api/site/plans")]
internal sealed class SitePlansController(SitePlanService plans, RoleAccess access) : ControllerBase
{
    private const long RequestLimit = SitePlanService.MaxBytes + 1024 * 1024;

    [HttpPost]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("site.plan.upload", "site-plan")]
    [RequestSizeLimit(RequestLimit)]
    [RequestFormLimits(MultipartBodyLengthLimit = RequestLimit)]
    public async Task<IResult> UploadAsync(IFormFile? file, CancellationToken token)
    {
        if (file is null)
        {
            ValidationFailure missing = new();
            missing.Add("file", "請選擇圖檔");
            return OperationResponse.Validation(missing);
        }

        await using Stream stream = file.OpenReadStream();
        return await plans.UploadAsync(file.FileName, file.Length, stream, token).ToHttpAsync();
    }

    [HttpGet("{id:guid}")]
    [AllowViewing]
    [AllowVisitor]
    [Authorize]
    public async Task<IResult> GetAsync(Guid id, CancellationToken token)
    {
        bool visitor = VisitorPrincipal.Is(User);
        string[]? visible = await access.VisibleSubsystemsAsync(User, token);
        bool hidden = visible is not null && (visitor
            ? !await plans.IsUsedByAsync(id, visible, token)
            : await plans.IsHiddenFromAsync(id, visible, token));
        SitePlan? plan = hidden ? null : await plans.FindAsync(id, token);
        if (plan is null)
        {
            return Results.NotFound();
        }

        // 圖檔以識別碼為鍵、內容不會改變，瀏覽器可長期快取（只限這個使用者的瀏覽器）；訪客的查看權會改變，不快取。
        Response.Headers.CacheControl = visitor ? "no-store" : "private, max-age=31536000, immutable";
        return Results.File(plan.Content, plan.MediaType);
    }
}
