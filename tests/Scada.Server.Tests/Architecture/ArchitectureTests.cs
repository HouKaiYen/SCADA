using System.Text.RegularExpressions;
using ArchUnitNET.Domain;
using ArchUnitNET.Fluent;
using ArchUnitNET.Loader;
using ArchUnitNET.xUnit;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Hosting;
using Scada.Server.Database;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.EquipmentControl.Writing;
using static ArchUnitNET.Fluent.ArchRuleDefinition;

namespace Scada.Server.Tests.Architecture;

/// <summary>
/// 後端結構規則（docs/development/code-organization.md「後端」）。
/// </summary>
public sealed partial class ArchitectureTests
{
    private const string ModulesNamespace = @"^Scada\.Server\.Modules(\..+)?$";

    private static readonly ArchUnitNET.Domain.Architecture Server =
        new ArchLoader().LoadAssemblies(typeof(ScadaDbContext).Assembly).Build();

    private static readonly string[] BusinessSuffixes =
        ["Controller", "Service", "Store", "Reader", "Worker", "Hub", "Driver", "Module"];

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
    public void ControlServiceDoesNotKnowIndividualProtocols()
    {
        IArchRule rule = Classes().That().Are(typeof(EquipmentControlService))
            .Should().NotDependOnAny(Types().That().Are(typeof(ModbusControlWriter), typeof(BacnetControlWriter),
                typeof(ModbusDriver), typeof(BacnetDriver), typeof(SimulatedPointDriver)))
            .Because("控制服務透過 IPointControlWriter 送出命令，新增協定時不需修改");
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

    /// <summary>
    /// 對外提供服務介面、同時在背景執行的服務維持 Service（design 決策 6，2026-12-16 使用者確認）。
    /// 只列舉明確的服務介面，新增時須同步更新此清單與規範。
    /// </summary>
    private static readonly System.Type[] BackgroundServiceContracts = [typeof(IEquipmentControl)];

    /// <summary>單純在背景執行的服務用 Worker；同時對外提供上列服務介面者維持 Service。</summary>
    [Fact]
    public void BackgroundServicesEndWithWorker()
    {
        string[] contracts = BackgroundServiceContracts.Select(contract => contract.FullName!).ToArray();
        IType[] servicesWithContract = Server.Classes
            .Where(item => item.ImplementedInterfaces.Any(contract => contracts.Contains(contract.FullName)))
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

    /// <summary>Data 只放資料表的實體與對應設定；查詢、存檔與刪除的程式放在外面。</summary>
    [Fact]
    public void DataFoldersOnlyDescribeTables()
    {
        string data = $"{Path.DirectorySeparatorChar}Data{Path.DirectorySeparatorChar}";
        string[] files = [.. Directory.GetFiles(Path.Combine(ModuleLayerTests.RepositoryRoot(), "src", "Scada.Server", "Modules"),
            "*.cs", SearchOption.AllDirectories).Where(file => file.Contains(data, StringComparison.Ordinal))];
        Assert.NotEmpty(files);
        Assert.Empty(files.Where(file => File.ReadAllText(file).Contains(nameof(ScadaDbContext), StringComparison.Ordinal))
            .Select(Path.GetFileName));
    }

    /// <summary>看到 Reader 就能確定只查資料：不存檔、不更新、不刪除。</summary>
    [Fact]
    public void ReadersDoNotWriteToTheDatabase()
    {
        string[] readers = Directory.GetFiles(Path.Combine(ModuleLayerTests.RepositoryRoot(), "src", "Scada.Server", "Modules"),
            "*Reader.cs", SearchOption.AllDirectories);
        Assert.NotEmpty(readers);
        Assert.Empty(readers.Where(file => DatabaseWrite().IsMatch(File.ReadAllText(file))).Select(Path.GetFileName));
    }

    [GeneratedRegex(@"\b(SaveChanges|ExecuteUpdate|ExecuteDelete|ExecuteSql)")]
    private static partial Regex DatabaseWrite();

    private static string SuffixPattern(IEnumerable<string> suffixes) => $"({string.Join('|', suffixes)})$";
}
