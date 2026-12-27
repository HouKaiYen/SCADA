namespace Scada.Server.Hosting;

/// <summary>紀錄等級的預設值：不輸出每一筆資料庫查詢，警告與錯誤照常輸出。</summary>
internal static class LoggingDefaults
{
    /// <summary>
    /// 放在最低順位，設定檔與環境變數
    /// Logging__LogLevel__Microsoft.EntityFrameworkCore.Database.Command=Information 仍可開啟查詢紀錄。
    /// </summary>
    public static void AddTo(IConfigurationManager configuration) => configuration.Sources.Insert(0,
        new Microsoft.Extensions.Configuration.Memory.MemoryConfigurationSource
        {
            InitialData = new Dictionary<string, string?>
            {
                ["Logging:LogLevel:Microsoft.EntityFrameworkCore.Database.Command"] = nameof(LogLevel.Warning)
            }
        });
}
