using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.HistoryRetention;

/// <summary>歷史讀值的保存期限；讀寫都限工程人員。</summary>
[Controller]
[Route("api/history-retention")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class HistoryRetentionController(HistoryRetentionService retention) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType<HistoryRetentionView>(StatusCodes.Status200OK)]
    public async Task<IResult> GetAsync(CancellationToken token)
    {
        return Results.Ok(await retention.ReadAsync(token));
    }

    [HttpPut]
    [AuditedOperation("history-retention.save", "history-retention")]
    [ProducesResponseType<HistoryRetentionView>(StatusCodes.Status200OK)]
    public Task<IResult> SaveAsync([FromBody] HistoryRetentionInput input, CancellationToken token)
    {
        return retention.SaveAsync(input, token).ToHttpAsync();
    }
}
