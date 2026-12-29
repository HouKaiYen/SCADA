using System.Text.RegularExpressions;
using ArchUnitNET.Domain;
using ArchUnitNET.Loader;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Tests.Architecture;

/// <summary>以實際程式檢查模組分層。</summary>
public sealed partial class ModuleLayerTests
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
    public void ModulesFollowLayers()
    {
        string[] violations = ModuleLayers.FindViolations(References().Concat(UsingReferences()));
        Assert.True(violations.Length == 0, $"違反模組分層或直接使用其他模組的內部型別：\n{string.Join('\n', violations)}");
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

    /// <summary>
    /// 原始碼的 using。編譯後常數只剩數值，nameof 只剩文字，型別檢查看不到，因此另外檢查引用的命名空間。
    /// </summary>
    private static IEnumerable<ModuleReference> UsingReferences()
    {
        string modules = Path.Combine(RepositoryRoot(), "src", "Scada.Server", "Modules");
        (string File, string Text, string Namespace)[] sources = Directory.EnumerateFiles(modules, "*.cs", SearchOption.AllDirectories)
            .Select(file => (File: file, Text: File.ReadAllText(file)))
            .Select(item => (item.File, item.Text, Namespace: ModuleNamespace().Match(item.Text).Groups[1].Value))
            .Where(item => item.Namespace.Length > 0).ToArray();
        HashSet<string> data = sources.Where(item => Path.GetFileName(Path.GetDirectoryName(item.File)) == "Data")
            .Select(item => item.Namespace).ToHashSet();
        return
            from source in sources
            from Match match in ModuleUsing().Matches(source.Text)
            let target = match.Groups[1].Value
            select new ModuleReference($"{source.Namespace}.{Path.GetFileNameWithoutExtension(source.File)}", $"{target}.*", data.Contains(target));
    }

    [GeneratedRegex(@"^namespace Scada\.Server\.Modules\.([\w.]+);", RegexOptions.Multiline)]
    private static partial Regex ModuleNamespace();

    [GeneratedRegex(@"^using (?:static )?Scada\.Server\.Modules\.([\w.]+);", RegexOptions.Multiline)]
    private static partial Regex ModuleUsing();

    internal static string RepositoryRoot()
    {
        DirectoryInfo? directory = new(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "SCADA.slnx")))
        {
            directory = directory.Parent;
        }
        return directory?.FullName ?? throw new InvalidOperationException("找不到 SCADA.slnx。");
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
}
