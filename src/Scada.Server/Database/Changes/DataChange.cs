namespace Scada.Server.Database.Changes;

/// <summary>一筆交易改過某一類資料的記號，由資料庫觸發程序寫入，與資料同時生效。</summary>
internal sealed record DataChange(string Kind, ulong TransactionId, DateTime ChangedAt)
{
    /// <summary>採集、警報判斷與連動使用的設定。</summary>
    public const string Settings = "settings";

    /// <summary>警報事件的發生、確認與復歸。</summary>
    public const string Alarms = "alarms";
}
