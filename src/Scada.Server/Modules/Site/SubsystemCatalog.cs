namespace Scada.Server.Modules.Site;

/// <summary>內建子系統的清單與固定特性；是否啟用與使用的頁面由案場設定決定。</summary>
internal static class SubsystemCatalog
{
    /// <summary>合法子系統代碼，順序與前端 preview-subsystems.ts 一致。</summary>
    public static readonly string[] Ids =
    [
        "hvac", "power", "energy", "lighting", "intercom", "ventilation", "water", "safety", "fire", "parking",
        "elevator", "surveillance", "access"
    ];

    /// <summary>子系統中文名稱，與前端 preview-subsystems.ts 一致，供錯誤訊息使用。</summary>
    public static readonly IReadOnlyDictionary<string, string> Names = new Dictionary<string, string>
    {
        ["hvac"] = "空調",
        ["power"] = "電力",
        ["energy"] = "能源管理",
        ["lighting"] = "照明",
        ["intercom"] = "對講機",
        ["ventilation"] = "送排風",
        ["water"] = "給排水",
        ["safety"] = "安全",
        ["fire"] = "消防",
        ["parking"] = "停管",
        ["elevator"] = "電梯",
        ["surveillance"] = "監視",
        ["access"] = "門禁"
    };

    /// <summary>子系統的中文名稱；代碼已不存在時回傳代碼本身。</summary>
    public static string NameOf(string subsystemId) => Names.GetValueOrDefault(subsystemId, subsystemId);

    /// <summary>不使用頁面的子系統：能源管理以卡片顯示電表與水表，啟用時不需配置頁面。</summary>
    public static readonly string[] WithoutPages = ["energy"];

    /// <summary>子系統是否使用頁面；能源管理以卡片顯示，設備不指定頁面。</summary>
    public static bool UsesPages(string subsystemId) => !WithoutPages.Contains(subsystemId);

    /// <summary>有自己畫面、不在平面圖放設備標記的子系統，與前端 equipment-pages.ts 一致。</summary>
    private static readonly string[] OwnScreens = ["lighting", "surveillance", "energy", "elevator"];

    /// <summary>子系統的平面圖頁能否另外放置設備與點位。</summary>
    public static bool HasEquipmentPlan(string subsystemId) => !OwnScreens.Contains(subsystemId);
}
