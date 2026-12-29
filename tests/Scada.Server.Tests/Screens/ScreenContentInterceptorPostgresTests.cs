using Scada.Server.Modules.Realtime;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Tests.Database;
using Scada.Server.Database;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Screens;
using Scada.Server.Modules.Site;

namespace Scada.Server.Tests.Screens;

/// <summary>
/// 畫面內容（頁面、設備、設備點位、圖控）儲存後清除畫面點位快取；在交易中則等交易提交後才清除。
/// 需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。
/// </summary>
public sealed class ScreenContentInterceptorPostgresTests
{
    private static ScadaDbContext? Create(ScreenPointCache cache)
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");
        return new ScadaDbContext(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(connection)
            .AddInterceptors(new ScreenContentInterceptor(cache)).Options);
    }

    [SkippableFact]
    public async Task SavingScreenContentInvalidatesTheCache()
    {
        ScreenPointCache cache = new();
        int invalidated = 0;
        cache.Invalidated += () => invalidated++;
        await using ScadaDbContext database = Create(cache)!;
        await SharedDatabase.MigrateAsync(database);

        database.Add(new Device(Guid.NewGuid(), "ventilation", "Unrelated module", "simulation"));
        await database.SaveChangesAsync();
        Assert.Equal(0, invalidated);

        Guid page = Guid.NewGuid();
        database.Add(new SitePage(page, $"P{page:N}"[..12], 0));
        await database.SaveChangesAsync();
        Assert.Equal(1, invalidated);
    }

    [SkippableFact]
    public async Task InsideATransactionTheCacheIsInvalidatedOnlyAfterCommit()
    {
        ScreenPointCache cache = new();
        int invalidated = 0;
        cache.Invalidated += () => invalidated++;
        await using ScadaDbContext database = Create(cache)!;
        await SharedDatabase.MigrateAsync(database);

        await using (IDbContextTransaction transaction = await database.Database.BeginTransactionAsync())
        {
            Guid page = Guid.NewGuid();
            database.Add(new SitePage(page, $"P{page:N}"[..12], 0));
            await database.SaveChangesAsync();
            Assert.Equal(0, invalidated);
            await transaction.CommitAsync();
        }
        Assert.Equal(1, invalidated);

        await using (IDbContextTransaction transaction = await database.Database.BeginTransactionAsync())
        {
            Guid page = Guid.NewGuid();
            database.Add(new SitePage(page, $"P{page:N}"[..12], 0));
            await database.SaveChangesAsync();
            await transaction.RollbackAsync();
        }
        Assert.Equal(1, invalidated);
    }
}
