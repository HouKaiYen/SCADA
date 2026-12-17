using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Site;

namespace Scada.Server.Tests.Site;

/// <summary>
/// 需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行，會遷移資料庫並寫入測試資料，請指向專用的測試資料庫。
/// 本機未設定時略過；CI（環境變數 CI=true）未設定時失敗。
/// </summary>
public sealed class SiteSchemaPostgresTests
{
    private static async Task<ScadaDbContext?> OpenAsync()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");
        ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(connection).Options);
        await database.Database.MigrateAsync();
        return database;
    }

    [SkippableFact]
    public async Task PageNamesAreUniqueIgnoringCase()
    {
        await using ScadaDbContext database = (await OpenAsync())!;
        string name = $"P{Guid.NewGuid():N}"[..12];
        database.Add(new SitePage(Guid.NewGuid(), name.ToUpperInvariant(), 0));
        await database.SaveChangesAsync();
        database.ChangeTracker.Clear();

        database.Add(new SitePage(Guid.NewGuid(), name.ToLowerInvariant(), 1));
        DbUpdateException error = await Assert.ThrowsAsync<DbUpdateException>(() => database.SaveChangesAsync());
        Assert.Equal(PostgresErrorCodes.UniqueViolation, ((PostgresException)error.InnerException!).SqlState);
    }

    [SkippableFact]
    public async Task PageUsedBySubsystemCannotBeDeleted()
    {
        await using ScadaDbContext database = (await OpenAsync())!;
        Guid pageId = Guid.NewGuid();
        string subsystem = $"t{Guid.NewGuid():N}"[..12];
        database.Add(new SitePage(pageId, $"P{pageId:N}"[..12], 0));
        database.Add(new SiteSubsystem(subsystem, true));
        database.Add(new SiteSubsystemPage(subsystem, pageId));
        await database.SaveChangesAsync();

        int deleted = 0;
        PostgresException error = await Assert.ThrowsAsync<PostgresException>(async () =>
            deleted = await database.Database.ExecuteSqlAsync($"DELETE FROM site_pages WHERE id = {pageId}"));
        Assert.Equal(PostgresErrorCodes.RestrictViolation, error.SqlState);
        Assert.Equal(0, deleted);
    }

    [SkippableFact]
    public async Task SiteTablesAndColumnsHaveChineseComments()
    {
        await using ScadaDbContext database = (await OpenAsync())!;
        List<string> missing = await database.Database.SqlQuery<string>($"""
            SELECT c.relname AS "Value"
            FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
            WHERE c.relkind = 'r' AND c.relname LIKE 'site\_%' AND obj_description(c.oid, 'pg_class') IS NULL
            UNION ALL
            SELECT c.relname || '.' || a.attname
            FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
            JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
            WHERE c.relkind = 'r' AND c.relname LIKE 'site\_%' AND col_description(c.oid, a.attnum) IS NULL
            """).ToListAsync();
        Assert.Empty(missing);
    }
}
