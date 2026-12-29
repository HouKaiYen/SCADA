namespace Scada.Server.Modules.DataImport;

/// <summary>點位發布回報的欄位路徑。</summary>
internal static class PointPath
{
    /// <summary>欄位路徑 points[3].addressId 中的 3；不是點位欄位時回傳 null。</summary>
    public static int? Index(string key)
    {
        int close = key.IndexOf(']', StringComparison.Ordinal);
        return key.StartsWith("points[", StringComparison.Ordinal) && int.TryParse(key.AsSpan(7, close - 7), out int index) ? index : null;
    }
}
