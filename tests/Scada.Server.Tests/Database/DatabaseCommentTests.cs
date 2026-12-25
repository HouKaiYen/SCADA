using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Scada.Server.Database;

namespace Scada.Server.Tests.Database;

/// <summary>每張資料表與每個欄位都要有中文註解，遷移後成為資料庫註解，供資料庫工具查看。</summary>
public sealed class DatabaseCommentTests
{
    [Fact]
    public void EveryTableAndColumnHasChineseComment()
    {
        // 只建立模型，不連線資料庫
        using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>()
            .UseNpgsql("Host=unused").Options);
        List<string> missing = [];
        foreach (IEntityType entity in database.GetService<IDesignTimeModel>().Model.GetEntityTypes().Where(item => item.GetTableName() is not null))
        {
            StoreObjectIdentifier table = StoreObjectIdentifier.Table(entity.GetTableName()!, entity.GetSchema());
            if (!HasChinese(entity.GetComment())) missing.Add(table.Name);
            missing.AddRange(entity.GetProperties()
                .Where(property => !HasChinese(property.GetComment()))
                .Select(property => $"{table.Name}.{property.GetColumnName(table)}"));
        }

        Assert.True(missing.Count == 0, "缺少中文註解：\n" + string.Join('\n', missing.Distinct().Order()));
    }

    private static bool HasChinese(string? comment) =>
        comment is not null && comment.Any(character => character is >= '\u4e00' and <= '\u9fff');
}
