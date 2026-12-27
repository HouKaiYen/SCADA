using Scada.Server.Modules.Energy.Meters;

namespace Scada.Server.Modules.Energy.Tariffs;

/// <summary>
/// 內建的公告單價，也定義各方案有哪些單價項目。
/// 電價：台電各類電價表（114/10/01 起實施）；水價：台水 2026/03/04、北水 105/03/01 起實施。皆含稅。
/// </summary>
internal static class TariffBuiltInRates
{
    public static readonly DateOnly EffectiveFrom = new(2000, 1, 1);

    /// <summary>依顯示順序排列的方案與單價項目。</summary>
    public static readonly IReadOnlyDictionary<string, (string Item, decimal Amount)[]> Plans =
        new Dictionary<string, (string Item, decimal Amount)[]>
        {
            ["lamp-home"] =
            [
                .. Seasonal("tier1", 1.78m, 1.78m),
                .. Seasonal("tier2", 2.55m, 2.26m),
                .. Seasonal("tier3", 3.8m, 3.13m),
                .. Seasonal("tier4", 5.14m, 4.24m),
                .. Seasonal("tier5", 6.44m, 5.27m),
                .. Seasonal("tier6", 8.86m, 7.03m),
            ],
            ["lamp-flat"] =
            [
                .. Seasonal("tier1", 2.71m, 2.28m),
                .. Seasonal("tier2", 3.76m, 3.1m),
                .. Seasonal("tier3", 4.46m, 3.61m),
                .. Seasonal("tier4", 7.08m, 5.56m),
                .. Seasonal("tier5", 7.43m, 5.83m),
            ],
            ["lamp-two"] =
            [
                .. Seasonal("basic", 75m, 75m),
                .. Seasonal("peak", 5.16m, 4.93m),
                .. Seasonal("off", 2.06m, 1.99m),
                .. Seasonal("extra", 1.04m, 1.04m),
            ],
            ["lamp-three"] =
            [
                .. Seasonal("basic", 75m, 75m),
                .. SummerOnly("peak", 7.13m),
                .. Seasonal("half", 4.69m, 4.48m),
                .. Seasonal("off", 2.06m, 1.99m),
                .. Seasonal("extra", 1.04m, 1.04m),
            ],
            ["lamp-std-two"] =
            [
                .. Seasonal("basic", 236.2m, 173.2m),
                .. Seasonal("basicOff", 47.2m, 34.6m),
                .. Seasonal("household", 262.5m, 262.5m),
                .. Seasonal("peak", 5.54m, 5.39m),
                .. Seasonal("sat", 2.76m, 2.65m),
                .. Seasonal("off", 2.27m, 2.15m),
            ],
            ["lamp-std-three"] =
            [
                .. Seasonal("basic", 236.2m, 173.2m),
                .. Seasonal("basicHalf", 173.2m, 173.2m),
                .. Seasonal("basicOff", 47.2m, 34.6m),
                .. Seasonal("household", 262.5m, 262.5m),
                .. SummerOnly("peak", 8.12m),
                .. Seasonal("half", 5.02m, 4.86m),
                .. Seasonal("sat", 2.5m, 2.4m),
                .. Seasonal("off", 2.23m, 2.12m),
            ],
            ["low-flat"] =
            [
                .. Seasonal("basic", 236.2m, 173.2m),
                .. Seasonal("energy", 4.08m, 3.87m),
            ],
            ["low-two"] =
            [
                .. Seasonal("basic", 236.2m, 173.2m),
                .. Seasonal("basicOff", 47.2m, 34.6m),
                .. Seasonal("household", 262.5m, 262.5m),
                .. Seasonal("peak", 5.54m, 5.39m),
                .. Seasonal("sat", 2.76m, 2.65m),
                .. Seasonal("off", 2.27m, 2.15m),
            ],
            ["low-three"] =
            [
                .. Seasonal("basic", 236.2m, 173.2m),
                .. Seasonal("basicHalf", 173.2m, 173.2m),
                .. Seasonal("basicOff", 47.2m, 34.6m),
                .. Seasonal("household", 262.5m, 262.5m),
                .. SummerOnly("peak", 8.12m),
                .. Seasonal("half", 5.02m, 4.86m),
                .. Seasonal("sat", 2.5m, 2.4m),
                .. Seasonal("off", 2.23m, 2.12m),
            ],
            ["high-two"] =
            [
                .. Seasonal("basic", 223.6m, 166.9m),
                .. Seasonal("basicOff", 44.7m, 33.3m),
                .. Seasonal("peak", 6.75m, 6.37m),
                .. Seasonal("sat", 2.77m, 2.54m),
                .. Seasonal("off", 2.71m, 2.46m),
            ],
            ["high-three"] =
            [
                .. Seasonal("basic", 223.6m, 166.9m),
                .. Seasonal("basicHalf", 166.9m, 166.9m),
                .. Seasonal("basicOff", 44.7m, 33.3m),
                .. SummerOnly("peak", 9.39m),
                .. Seasonal("half", 5.85m, 5.47m),
                .. Seasonal("sat", 2.6m, 2.41m),
                .. Seasonal("off", 2.53m, 2.32m),
            ],
            ["ehv-two"] =
            [
                .. Seasonal("basic", 217.3m, 160.6m),
                .. Seasonal("basicOff", 43.4m, 32.1m),
                .. Seasonal("peak", 6.17m, 5.79m),
                .. Seasonal("sat", 2.73m, 2.48m),
                .. Seasonal("off", 2.55m, 2.28m),
            ],
            ["ehv-three"] =
            [
                .. Seasonal("basic", 217.3m, 160.6m),
                .. Seasonal("basicHalf", 160.6m, 160.6m),
                .. Seasonal("basicOff", 43.4m, 32.1m),
                .. SummerOnly("peak", 8.69m),
                .. Seasonal("half", 5.38m, 5.03m),
                .. Seasonal("sat", 2.5m, 2.31m),
                .. Seasonal("off", 2.4m, 2.18m),
            ],
            ["twc"] = Water([7.35m, 9.45m, 11.55m, 12.075m],
                [17.85m, 35.7m, 66.15m, 196.35m, 357m, 963.9m, 1909.95m, 5301.45m], 5m),
            ["tpe"] = Water([5m, 6.7m, 8.5m, 14m, 20m],
                [17m, 68m, 126m, 374m, 680m, 1836m, 3638m, 10098m], 0.5m)
        };

    private static (string Item, decimal Amount)[] Seasonal(string name, decimal summer, decimal other) =>
        [($"{name}.summer", summer), ($"{name}.other", other)];

    /// <summary>三段式非夏月沒有尖峰時段。</summary>
    private static (string Item, decimal Amount)[] SummerOnly(string name, decimal summer) => [($"{name}.summer", summer)];

    private static (string Item, decimal Amount)[] Water(decimal[] tiers, decimal[] basics, decimal conservation) =>
        [.. tiers.Select((amount, index) => ($"tier{index + 1}", amount)),
            .. basics.Select((amount, index) => ($"basic.{TariffCatalog.Calibers[index]}", amount)),
            ("levy.conservation", conservation), ("levy.sewage", 5m)];
}
