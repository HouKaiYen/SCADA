using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Scada.Server.Database;
using Scada.Server.Modules.ConfigVersions;
using Scada.Server.Modules.ConfigVersions.Snapshots;

namespace Scada.Server.Tests.Database;

/// <summary>每張資料表都要決定是否納入設定版本，避免新功能的設定在退回版本時被遺漏。</summary>
public sealed class ConfigTablesTests
{
    [Fact]
    public void EveryTableIsIncludedOrExcludedWithAReason()
    {
        // 只建立模型，不連線資料庫
        using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql("Host=unused").Options);
        string[] tables = [.. database.Model.GetEntityTypes().Select(entity => entity.GetTableName()).OfType<string>().Distinct().Order()];
        string[] classified = [.. ConfigTables.Included, .. ConfigTables.Excluded.Keys];

        Assert.Equal(classified.Length, classified.Distinct().Count());
        Assert.Equal(tables, classified.Order());
        Assert.All(ConfigTables.Excluded.Values, reason => Assert.NotEmpty(reason));
    }

    [Fact]
    public void SecretColumnsAreNeverSaved()
    {
        using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql("Host=unused").Options);
        string[] secrets = [.. database.Model.GetEntityTypes().Where(entity => ConfigTables.Included.Contains(entity.GetTableName()))
            .SelectMany(entity => entity.GetFlattenedProperties())
            .Select(property => property.GetColumnName()).Where(name => name.Contains("password", StringComparison.Ordinal)).Distinct()];

        Assert.Equal(ConfigTables.SecretColumns.Order(), secrets.Order());
    }

    [Fact]
    public void ColumnNamesDoNotClashWithRowAliases()
    {
        using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql("Host=unused").Options);
        Assert.DoesNotContain(database.Model.GetEntityTypes().Where(entity => ConfigTables.Included.Contains(entity.GetTableName()))
            .SelectMany(entity => entity.GetFlattenedProperties()).Select(property => property.GetColumnName()),
            name => name is "exported_row" or "current_row" or "saved_row");
    }
}
