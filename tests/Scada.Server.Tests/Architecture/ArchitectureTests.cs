using ArchUnitNET.Domain;
using ArchUnitNET.Fluent;
using ArchUnitNET.Loader;
using ArchUnitNET.xUnit;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Hosting;
using Scada.Server.Database;
using static ArchUnitNET.Fluent.ArchRuleDefinition;

namespace Scada.Server.Tests.Architecture;

/// <summary>
/// 後端結構規則（docs/development/code-organization.md「後端」）。
/// </summary>
public sealed class ArchitectureTests
{
    private const string ModulesNamespace = @"^Scada\.Server\.Modules(\..+)?$";

    private static readonly ArchUnitNET.Domain.Architecture Server =
        new ArchLoader().LoadAssemblies(typeof(ScadaDbContext).Assembly).Build();

    private static readonly string[] BusinessSuffixes =
        ["Controller", "Service", "Store", "Worker", "Hub", "Driver", "Module"];

    private static readonly string[] ForbiddenSuffixes =
        ["Helper", "Utils", "Manager", "ApiService", "Management", "Queries"];

    [Fact]
    public void ControllersDoNotUseTheDatabaseContextDirectly()
    {
        IArchRule rule = Classes().That().HaveNameEndingWith("Controller")
            .Should().NotDependOnAny(Types().That().Are(typeof(ScadaDbContext)))
            .Because("Controller 經同模組的 Service 或 Store 存取資料");
        rule.Check(Server);
    }

    [Fact]
    public void BusinessClassesResideInModules()
    {
        IArchRule rule = Classes().That().HaveNameMatching(SuffixPattern(BusinessSuffixes))
            .Should().ResideInNamespaceMatching(ModulesNamespace)
            .Because("業務類別放在所屬的 Modules/<Module>/，模組外只放基礎設施");
        rule.Check(Server);
    }

    [Fact]
    public void ProjectRootNamespaceHasNoTypes()
    {
        IArchRule rule = Types().That().ResideInNamespace("Scada.Server")
            .Should().NotExist()
            .Because("程式檔放在所屬的 Modules/<Module>/ 或基礎設施目錄，根目錄只留 Program.cs");
        rule.Check(Server);
    }

    [Fact]
    public void ControllersAndHubsUseTheirRoleSuffix()
    {
        Classes().That().AreAssignableTo(typeof(ControllerBase))
            .Should().HaveNameEndingWith("Controller").Check(Server);
        Classes().That().AreAssignableTo(typeof(Hub))
            .Should().HaveNameEndingWith("Hub").Check(Server);
    }

    /// <summary>單純在背景執行的服務用 Worker；同時對外提供服務介面者（例如 IEquipmentControl）維持 Service。</summary>
    [Fact]
    public void BackgroundServicesEndWithWorker()
    {
        IType[] servicesWithContract = Server.Classes
            .Where(item => item.ImplementedInterfaces.Any(contract =>
                contract.FullName.StartsWith("Scada.Server.", StringComparison.Ordinal)))
            .Cast<IType>()
            .ToArray();
        Classes().That().AreAssignableTo(typeof(BackgroundService)).And().AreNot(servicesWithContract)
            .Should().HaveNameEndingWith("Worker").Check(Server);
    }

    [Fact]
    public void ForbiddenSuffixesAreNotUsed() =>
        Types().Should().NotHaveNameMatching(SuffixPattern(ForbiddenSuffixes))
            .Because("以 Service、Store 等角色後綴或領域名詞命名")
            .Check(Server);

    private static string SuffixPattern(IEnumerable<string> suffixes) => $"({string.Join('|', suffixes)})$";
}
