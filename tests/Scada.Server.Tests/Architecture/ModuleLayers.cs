namespace Scada.Server.Tests.Architecture;

/// <summary>一個型別使用另一個型別；命名空間都在 Scada.Server.Modules 之下。</summary>
/// <param name="TargetIsData">被使用的是資料表類別，或資料表欄位所用的型別。</param>
internal sealed record ModuleReference(string Source, string Target, bool TargetIsData = false);

/// <summary>
/// 後端模組的分層與對外入口（openspec/specs/backend-module-layers）。
/// 上層可使用下層，下層不可使用上層，同層不可互相使用；其他模組只使用模組最上層的型別與資料表類別。
/// </summary>
internal static class ModuleLayers
{
    public const string Root = "Scada.Server.Modules.";

    private static readonly string[][] Layers =
    [
        ["Accounts", "Audit", "EditLocks", "Licensing", "Realtime"],
        ["Points"],
        ["Communication"],
        ["Site", "Equipment"],
        ["Alarms", "EquipmentControl", "Energy", "Graphics", "Cameras", "PointTrends", "Reliability"],
        ["Acquisition", "Sampling", "DataImport", "CommunicationStatus", "Screens", "Reports", "ConfigVersions", "HistoryRetention"],
    ];

    /// <summary>Acquisition 拆開前，子資料夾先以預定的模組計算；拆完後移除。</summary>
    private static readonly Dictionary<string, string> PlannedModules = new()
    {
        ["Acquisition.Modbus"] = "Communication",
        ["Acquisition.Bacnet"] = "Communication",
        ["Acquisition.Decoding"] = "Points",
        ["Acquisition.History"] = "Points",
        ["Acquisition.Sampling"] = "Sampling",
        ["Acquisition.DeviceImport"] = "DataImport",
        ["Acquisition.PointTable"] = "DataImport",
        ["Acquisition.Status"] = "CommunicationStatus",
    };

    private static readonly Dictionary<string, int> LayerOf = Layers
        .SelectMany((modules, layer) => modules.Select(module => (module, layer)))
        .ToDictionary(item => item.module, item => item.layer);

    public static bool IsKnown(string module) => LayerOf.ContainsKey(module);

    /// <summary>型別所屬的模組；type 為去掉 <see cref="Root"/> 的完整名稱，例如 Energy.Meters.MeterService。</summary>
    public static string ModuleOf(string type)
    {
        string[] parts = type.Split('.');
        return parts.Length > 2 && PlannedModules.TryGetValue($"{parts[0]}.{parts[1]}", out string? planned)
            ? planned
            : parts[0];
    }

    /// <summary>列出違反的引用，每項一行：「種類 使用者 -> 被使用的型別」。</summary>
    public static string[] FindViolations(IEnumerable<ModuleReference> references)
    {
        ModuleReference[] crossing = references
            .Where(item => ModuleOf(item.Source) != ModuleOf(item.Target))
            .Distinct()
            .ToArray();
        ILookup<string, string> peers = crossing
            .Where(item => LayerOf[ModuleOf(item.Source)] == LayerOf[ModuleOf(item.Target)])
            .Select(item => (Source: ModuleOf(item.Source), Target: ModuleOf(item.Target)))
            .Distinct()
            .ToLookup(item => item.Source, item => item.Target);

        List<string> violations = [];
        foreach (ModuleReference item in crossing)
        {
            int source = LayerOf[ModuleOf(item.Source)];
            int target = LayerOf[ModuleOf(item.Target)];
            if (source < target)
            {
                violations.Add($"反向 {item.Source} -> {item.Target}");
            }
            else if (source == target && Reaches(peers, ModuleOf(item.Target), ModuleOf(item.Source)))
            {
                violations.Add($"互相 {item.Source} -> {item.Target}");
            }

            if (!item.TargetIsData && item.Target.Split('.').Length > 2)
            {
                violations.Add($"內部 {item.Source} -> {item.Target}");
            }
        }

        return violations.Distinct().Order(StringComparer.Ordinal).ToArray();
    }

    private static bool Reaches(ILookup<string, string> peers, string from, string to)
    {
        HashSet<string> visited = [from];
        Queue<string> pending = new(visited);
        while (pending.TryDequeue(out string? module))
        {
            if (module == to)
            {
                return true;
            }

            foreach (string next in peers[module].Where(visited.Add))
            {
                pending.Enqueue(next);
            }
        }

        return false;
    }
}
