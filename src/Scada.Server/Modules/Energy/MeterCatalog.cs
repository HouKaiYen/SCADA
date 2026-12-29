using Scada.Server.Modules.Energy.Tariffs;

namespace Scada.Server.Modules.Energy;

/// <summary>水電表的類型與量測項目，順序即卡片顯示順序。</summary>
internal static class MeterCatalog
{
    public const string Subsystem = "energy";
    public const string Electric = "electric";
    public const string Water = "water";

    public const string Power = "power";
    public const string ReactivePower = "reactivePower";
    public const string PowerFactor = "powerFactor";
    public const string Energy = "energy";

    private static readonly string[] ElectricItems =
        ["voltage", "current", Power, "frequency", ReactivePower, PowerFactor, Energy];

    private static readonly string[] WaterItems = ["flow", "volume"];

    /// <summary>虛擬電表可顯示與查詢的項目：可相加的項目，以及由總功率與總虛功率計算的功率因數。</summary>
    public static readonly string[] VirtualItems = [Power, ReactivePower, PowerFactor, Energy];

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

/// <summary>
/// 計價方案、水表口徑與各方案的單價項目代碼。計價結構（時段、季節、級距）由程式定義，金額保存在資料庫。
/// </summary>
internal static class TariffCatalog
{
    public const int DefaultCaliber = 50;

    public static readonly int[] Calibers = [13, 20, 25, 40, 50, 75, 100, 150];

    private static readonly string[] WaterPlans = ["twc", "tpe"];

    /// <summary>全部方案，依電價、水價的顯示順序。</summary>
    public static string[] AllPlans => [.. TariffBuiltInRates.Plans.Keys];

    /// <summary>方案的單價項目；不在清單內的方案回傳 null。</summary>
    public static string[]? RateItems(string planId) =>
        TariffBuiltInRates.Plans.TryGetValue(planId, out (string Item, decimal Amount)[]? rates)
            ? [.. rates.Select(rate => rate.Item)]
            : null;

    public static string[] Plans(string kind) => kind == MeterCatalog.Water ? WaterPlans : [.. AllPlans.Except(WaterPlans)];

    public static string[] DefaultShown(string kind) => kind == MeterCatalog.Water ? ["twc"] : ["high-two", "high-three"];
}
