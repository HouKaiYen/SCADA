namespace Scada.Server.Modules.ConfigVersions;

/// <summary>整個案場工程設定的一個版本。內容由資料庫直接產生與讀取，不載入程式。</summary>
internal sealed class ConfigVersion
{
    public const string Manual = "manual";
    public const string Automatic = "auto";

    public Guid Id { get; init; }
    public required string Name { get; init; }
    public string? Note { get; init; }
    public required string Kind { get; init; }
    public required string SavedBy { get; init; }
    public DateTime SavedAt { get; init; }

    /// <summary>儲存當時設定資料表的結構版號；與目前不同時無法套用。</summary>
    public required string Structure { get; init; }

    /// <summary>各設定資料表的全部內容（資料表名稱對應資料列）。</summary>
    public string Content { get; init; } = "{}";

    /// <summary>以本機金鑰加密的攝影機密碼（「資料表:識別碼」對應密文）；較早儲存的版本為 null。</summary>
    public string? CameraPasswords { get; init; }
}
