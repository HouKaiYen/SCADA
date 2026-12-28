namespace Scada.Server.Modules.Audit;

/// <summary>稽核模組定義、由各模組實作：提供不經稽核中介層、由模組自己保存的紀錄（例如設備控制命令），併入稽核查詢。</summary>
internal interface IAuditEntrySource
{
    /// <summary>
    /// 依查詢條件回傳最新的至多 limit 筆，新的在前（時間相同時以識別碼由大到小）。
    /// 設定分類（Category）的篩選只針對經稽核中介層記錄的操作；指定分類時此類紀錄不納入。
    /// </summary>
    Task<List<AuditReader.Entry>> ListAsync(int limit, AuditReader.Filter filter, CancellationToken token);
}
