using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Tests.Audit;

public sealed class ExportServiceTests
{
    [Theory]
    [InlineData("unknown", "csv", 1, ExportResult.Invalid)]
    [InlineData("operation-log", "pdf", 1, ExportResult.Invalid)]
    [InlineData("operation-log", "csv", 0, ExportResult.Invalid)]
    [InlineData("operation-log", "csv", 100_001, ExportResult.Invalid)]
    [InlineData("login-records", "csv", 1, ExportResult.Forbidden)]
    [InlineData("config-records", "csv", 1, ExportResult.Forbidden)]
    // 連不到資料庫：通過檢查但記不下來，畫面不得匯出
    [InlineData("operation-log", "csv", 100_000, ExportResult.Unrecorded)]
    internal async Task RequestIsCheckedBeforeItIsRecorded(string content, string format, int rows, ExportResult expected)
    {
        await using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>()
            .UseNpgsql("Host=127.0.0.1;Port=1;Database=none;Username=none;Timeout=1").Options);
        ExportService audit = new(database, TimeProvider.System, NullLogger<ExportService>.Instance);
        ClaimsPrincipal user = new(new ClaimsIdentity([new Claim(ClaimTypes.Name, "operator")], "test"));

        Assert.Equal(expected, await audit.RecordAsync(content, format, rows, user, null, null, default));
    }
}
