using System.Text.RegularExpressions;
using Scada.Server.Modules.Alarms;

namespace Scada.Server.Tests.Alarms;

public sealed partial class AlarmIconsTests
{
    [Fact]
    public void KnownIconsMatchTheFrontendIconCatalog()
    {
        DirectoryInfo? root = new(AppContext.BaseDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName, "SCADA.slnx")))
        {
            root = root.Parent;
        }

        Assert.NotNull(root);
        string catalog = File.ReadAllText(Path.Combine(root.FullName, "web", "src", "features", "equipment", "model", "icons.ts"));
        // 只取圖示選擇器提供的清單（iconSections 之前的分組定義）
        string groups = catalog[..catalog.IndexOf("export const iconSections", StringComparison.Ordinal)];
        string[] offered = [.. CatalogKind().Matches(groups).Select(match => match.Groups[1].Value).Order(StringComparer.Ordinal)];

        Assert.NotEmpty(offered);
        Assert.Equal(offered, AlarmIcons.Known.Order(StringComparer.Ordinal));
    }

    [GeneratedRegex(@"kind: '([A-Za-z]+)'")]
    private static partial Regex CatalogKind();
}
