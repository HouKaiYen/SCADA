using ArchUnitNET.Domain;
using ArchUnitNET.Loader;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Tests.Architecture;

/// <summary>以實際程式檢查模組分層；尚未處理的項目列在 ModuleLayerBacklog.txt，清單只能縮短。</summary>
public sealed class ModuleLayerTests
{
    private static readonly ArchUnitNET.Domain.Architecture Server =
        new ArchLoader().LoadAssemblies(typeof(ScadaDbContext).Assembly).Build();

    [Fact]
    public void EveryModuleHasALayer()
    {
        string[] unknown = ModuleTypes().Select(type => ModuleLayers.ModuleOf(NameOf(type)))
            .Distinct().Where(module => !ModuleLayers.IsKnown(module)).Order().ToArray();
        Assert.True(unknown.Length == 0, $"請在 ModuleLayers 指定層級：{string.Join("、", unknown)}");
    }

    [Fact]
    public void ModulesFollowLayersExceptTheBacklog()
    {
        string[] actual = ModuleLayers.FindViolations(References());
        string[] backlog = File.ReadAllLines(BacklogPath()).Where(line => line.Length > 0).ToArray();

        string[] added = actual.Except(backlog).ToArray();
        string[] resolved = backlog.Except(actual).ToArray();

        Assert.True(added.Length == 0 && resolved.Length == 0,
            $"新增的違反（請修正，不可加入清單）：\n{string.Join('\n', added)}\n\n" +
            $"已解決（請從 ModuleLayerBacklog.txt 移除）：\n{string.Join('\n', resolved)}");
    }

    private static IEnumerable<ModuleReference> References()
    {
        HashSet<string> data = DataTypes();
        return
            from type in ModuleTypes()
            from target in type.Dependencies.Select(dependency => dependency.Target)
            where IsInModule(target)
            select new ModuleReference(NameOf(type), NameOf(target), data.Contains(NameOf(target)));
    }

    private static IEnumerable<IType> ModuleTypes() => Server.Types.Where(IsInModule);

    // 直接放在 Modules 之下的共用型別（OperationResult）不屬於任何模組。
    private static bool IsInModule(IType type) =>
        type.FullName.StartsWith(ModuleLayers.Root, StringComparison.Ordinal) && NameOf(type).Contains('.');

    // 巢狀與編譯器產生的型別算在外層型別；泛型去掉參數個數。
    private static string NameOf(IType type) => Normalize(type.FullName);

    private static string Normalize(string fullName) =>
        fullName[ModuleLayers.Root.Length..].Split('+', '/', '`', '<')[0];

    private static HashSet<string> DataTypes()
    {
        System.Type[] entities = typeof(ScadaDbContext).Assembly.GetTypes()
            .SelectMany(type => type.GetInterfaces())
            .Where(item => item.IsGenericType && item.GetGenericTypeDefinition() == typeof(IEntityTypeConfiguration<>))
            .Select(item => item.GetGenericArguments()[0])
            .ToArray();
        return entities
            .Concat(entities.SelectMany(entity => entity.GetProperties()).SelectMany(property => Unwrap(property.PropertyType)))
            .Where(type => type.FullName?.StartsWith(ModuleLayers.Root, StringComparison.Ordinal) == true)
            .Select(type => Normalize(type.FullName!))
            .ToHashSet();
    }

    private static IEnumerable<System.Type> Unwrap(System.Type type) =>
        type.IsArray ? Unwrap(type.GetElementType()!)
        : type.IsGenericType ? type.GetGenericArguments().SelectMany(Unwrap)
        : [type];

    private static string BacklogPath() =>
        Path.Combine(AppContext.BaseDirectory, "Architecture", "ModuleLayerBacklog.txt");
}
