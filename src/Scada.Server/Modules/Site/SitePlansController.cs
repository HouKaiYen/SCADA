using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Site;

[Controller]
[Route("api/site/plans")]
internal sealed class SitePlansController(SitePlanService plans) : ControllerBase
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
    [Authorize]
    public async Task<IResult> GetAsync(Guid id, CancellationToken token)
    {
        SitePlan? plan = await plans.FindAsync(id, token);
        if (plan is null)
        {
            return Results.NotFound();
        }

        // 圖檔以識別碼為鍵、內容不會改變，瀏覽器可長期快取（只限這個使用者的瀏覽器）。
        Response.Headers.CacheControl = "private, max-age=31536000, immutable";
        return Results.File(plan.Content, plan.MediaType);
    }
}
