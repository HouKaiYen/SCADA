namespace Scada.Server.Modules.EquipmentControl.VirtualButtons;

/// <summary>
/// 連動節點圖中虛擬按鍵與控制群組的寫法（vbtn:識別碼、group:識別碼），與實體點位識別碼區分；
/// 排程則以對象種類 button、group 區分。
/// </summary>
internal static class VirtualTargets
{
    public const string ButtonKind = "button", GroupKind = "group";
    private const string ButtonPrefix = "vbtn:", GroupPrefix = "group:";

    public static string Button(Guid id) => ButtonPrefix + id.ToString();

    public static string Group(Guid id) => GroupPrefix + id.ToString();

    public static bool TryButton(string? target, out Guid id) => TryRead(target, ButtonPrefix, out id);

    public static bool TryGroup(string? target, out Guid id) => TryRead(target, GroupPrefix, out id);

    public static bool IsVirtual(string? target) => TryButton(target, out _) || TryGroup(target, out _);

    /// <summary>識別碼統一為小寫連字號寫法，供引用查詢比對；不是按鍵或群組時原樣回傳。</summary>
    public static string Canonical(string target) => TryButton(target, out Guid button) ? Button(button)
        : TryGroup(target, out Guid group) ? Group(group) : target;

    public static Guid[] ButtonIds(IEnumerable<string> targets) => Ids(targets, ButtonPrefix);

    public static Guid[] GroupIds(IEnumerable<string> targets) => Ids(targets, GroupPrefix);

    private static Guid[] Ids(IEnumerable<string> targets, string prefix) => [.. targets
        .Select(target => TryRead(target, prefix, out Guid id) ? id : Guid.Empty).Where(id => id != Guid.Empty).Distinct()];

    private static bool TryRead(string? target, string prefix, out Guid id)
    {
        id = Guid.Empty;
        return target?.StartsWith(prefix, StringComparison.Ordinal) == true && Guid.TryParse(target[prefix.Length..], out id);
    }
}
