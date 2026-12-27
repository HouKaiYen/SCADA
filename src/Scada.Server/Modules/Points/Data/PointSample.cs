

namespace Scada.Server.Modules.Points;

internal sealed record PointSample(Guid PointId, DateTime SampledAt, double? Value, string Quality)
{
    /// <summary>來源的通訊被人為停用；不是讀不到。</summary>
    public const string DisabledQuality = "disabled";

    /// <summary>只供目前值使用（水電表未達儲存條件的讀值）：下一筆寫入時刪除，不屬於歷史。</summary>
    public bool CurrentOnly { get; init; }

    /// <summary>多位元組合未定義時的組合位元；只隨本次推送帶出，不保存。</summary>
    public string? Bits { get; init; }

    internal string Version => SampledAt.ToString("yyyy-MM-dd'T'HH:mm:ss.ffffff'Z'",
        System.Globalization.CultureInfo.InvariantCulture);
}
