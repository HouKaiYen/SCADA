namespace Scada.Server.Modules.Energy;

/// <summary>水電表的類型與量測項目，順序即卡片顯示順序。</summary>
internal static class MeterCatalog
{
    public const string Subsystem = "energy";
    public const string Electric = "electric";
    public const string Water = "water";

    private static readonly string[] ElectricItems =
        ["voltage", "current", "power", "frequency", "reactivePower", "powerFactor", "energy"];

    private static readonly string[] WaterItems = ["flow", "volume"];

    public static bool IsKind(string? kind) => kind is Electric or Water;

    public static string[] Items(string kind) => kind == Water ? WaterItems : ElectricItems;

    /// <summary>瞬時量（功率或瞬間流量）與累計讀值（累計電量或累計流量）的項目代碼。</summary>
    public static (string Rate, string Counter) MainItems(string kind) =>
        kind == Water ? ("flow", "volume") : ("power", "energy");

    /// <summary>累計讀值以區間用量呈現，其他為瞬時量。</summary>
    public static bool IsCounter(string item) => item is "energy" or "volume";

    public static string Unit(string item) => item switch
    {
        "voltage" => "V",
        "current" => "A",
        "power" => "kW",
        "frequency" => "Hz",
        "reactivePower" => "kvar",
        "energy" => "kWh",
        "flow" => "m³/h",
        "volume" => "m³",
        _ => ""
    };
}

/// <summary>計價方案與水表口徑的代碼；費率表維護上線前固定於此。</summary>
internal static class TariffCatalog
{
    public const int DefaultCaliber = 50;

    public static readonly int[] Calibers = [13, 20, 25, 40, 50, 75, 100, 150];

    private static readonly string[] ElectricPlans =
        ["lamp-flat", "lamp-two", "lamp-three", "low-flat", "low-two", "high-two", "high-three"];

    private static readonly string[] WaterPlans = ["twc", "tpe"];

    public static string[] Plans(string kind) => kind == MeterCatalog.Water ? WaterPlans : ElectricPlans;

    public static string[] DefaultShown(string kind) => kind == MeterCatalog.Water ? ["twc"] : ["high-two", "high-three"];
}
