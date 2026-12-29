using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Scada.Server.Database;

namespace Scada.Server.Tests.Database;

/// <summary>
/// 資料表以 scada_ 開頭；資料表、欄位、主鍵、索引、外鍵與檢查條件的名稱只用小寫英數與底線，
/// 並且明確指定，不使用 EF 依類別與屬性自動產生的名稱。
/// </summary>
public sealed partial class DatabaseNamingTests
{
    /// <summary>PostgreSQL 超過此長度會截斷名稱。</summary>
    private const int MaxLength = 63;

    [GeneratedRegex("^[a-z0-9_]+$")]
    private static partial Regex LowerSnakeCase();

    private static IEntityType[] EntityTypes()
    {
        // 只建立模型，不連線資料庫；檢查條件只存在於設計階段模型
        using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql("Host=unused").Options);
        return [.. database.GetService<IDesignTimeModel>().Model.GetEntityTypes().Where(entity => entity.GetTableName() is not null)];
    }

    private static bool Invalid(string? name) =>
        name is null || name.Length > MaxLength || !LowerSnakeCase().IsMatch(name);

    private static void AssertNone(string kind, IEnumerable<string> invalid)
    {
        string[] found = [.. invalid.Distinct().Order(StringComparer.Ordinal)];
        Assert.True(found.Length == 0, $"{kind}名稱不符合規則（{found.Length}）：{string.Join(", ", found)}");
    }

    [Fact]
    public void EveryTableStartsWithThePrefix() => AssertNone("資料表", EntityTypes().Select(entity => entity.GetTableName()!)
        .Where(name => !name.StartsWith("scada_", StringComparison.Ordinal) || Invalid(name)));

    [Fact]
    public void EveryColumnIsLowerSnakeCase() => AssertNone("欄位", EntityTypes().SelectMany(entity => entity.GetFlattenedProperties()
        .Where(property => Invalid(property.GetColumnName()))
        .Select(property => $"{entity.GetTableName()}.{property.GetColumnName()}")));

    [Fact]
    public void EveryPrimaryAndAlternateKeyIsNamedExplicitly() => AssertNone("主鍵與替代鍵", EntityTypes()
        .SelectMany(entity => entity.GetDeclaredKeys())
        .Where(key => Invalid(key.GetName()) || key.GetName() == key.GetDefaultName())
        .Select(key => $"{key.DeclaringEntityType.GetTableName()}.{key.GetName()}"));

    [Fact]
    public void EveryIndexIsNamedExplicitly() => AssertNone("索引", EntityTypes()
        .SelectMany(entity => entity.GetDeclaredIndexes())
        .Where(index => Invalid(index.GetDatabaseName()) || index.GetDatabaseName() == index.GetDefaultDatabaseName())
        .Select(index => $"{index.DeclaringEntityType.GetTableName()}.{index.GetDatabaseName()}"));

    [Fact]
    public void EveryForeignKeyIsNamedExplicitly() => AssertNone("外鍵", EntityTypes()
        .SelectMany(entity => entity.GetDeclaredForeignKeys())
        // 與主鍵同表同欄位的擁有關係不會產生限制條件
        .Where(key => key.GetConstraintName() is not null)
        .Where(key => Invalid(key.GetConstraintName()) || key.GetConstraintName() == key.GetDefaultName())
        .Select(key => $"{key.DeclaringEntityType.GetTableName()}.{key.GetConstraintName()}"));

    [Fact]
    public void EveryCheckConstraintIsLowerSnakeCase() => AssertNone("檢查條件", EntityTypes()
        .SelectMany(entity => entity.GetCheckConstraints())
        .Where(check => Invalid(check.Name))
        .Select(check => $"{check.EntityType.GetTableName()}.{check.Name}"));
}
