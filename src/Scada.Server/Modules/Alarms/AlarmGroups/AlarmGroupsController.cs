using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Alarms.AlarmGroups;

[ApiController]
[Route("api/alarm-groups")]
internal sealed class AlarmGroupsController(AlarmGroupService groups, IAuthorizationService authorization,
    RoleAccess access) : ControllerBase
{
    /// <summary>可修改群組的人員讀到整份清單，其他人只讀到可查看子系統的成員。</summary>
    [HttpGet]
    [AllowViewing]
    [AllowVisitor]
    [Authorize]
    public async Task<IResult> GetAsync(CancellationToken token)
    {
        bool editor = (await authorization.AuthorizeAsync(User, AccountsModule.Import)).Succeeded;
        string[]? visible = editor ? null : await access.VisibleSubsystemsAsync(User, token);
        return await groups.GetAsync(visible, VisitorPrincipal.Is(User), token).ToHttpAsync();
    }

    [HttpPut]
    [Authorize(Policy = AccountsModule.Import)]
    [AuditedOperation("alarm.groups.save", "alarm-groups")]
    public Task<IResult> SaveAsync([FromBody] AlarmGroupService.Edit input, CancellationToken token)
    {
        return groups.SaveAsync(input, summary => HttpContext.Items[AuditedOperationAttribute.SummaryKey] = summary, token)
            .ToHttpAsync();
    }
}
