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
