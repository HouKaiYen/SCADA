using System.Text.Json;

namespace Scada.Server.Modules.SystemHost;

/// <summary>
/// 開機自動啟動的設定檔。存檔案而不是資料庫，因為開機工作與右下角圖示要在 SCADA 執行前讀取。
/// </summary>
internal sealed class StartupSettingFile(string path)
{
    public static StartupSettingFile From(IConfiguration configuration) => new(configuration["StartupSetting:Path"]
        ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
            "SCADA", "startup", "startup.json"));

    /// <summary>是否開機自動啟動；遺失、損壞或無法讀取時視為開啟。</summary>
    public bool Read()
    {
        try
        {
            using JsonDocument document = JsonDocument.Parse(File.ReadAllBytes(path));
            return document.RootElement.ValueKind != JsonValueKind.Object
                || !document.RootElement.TryGetProperty("startsAtBoot", out JsonElement value)
                || value.ValueKind != JsonValueKind.False;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException)
        {
            return true;
        }
    }
}
