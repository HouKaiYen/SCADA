namespace Scada.Server.Modules.Audit;

[AttributeUsage(AttributeTargets.Method)]
internal sealed class AuditedOperationAttribute(string operation, string? target = null) : Attribute
{
    /// <summary>動作內才能判斷是否稽核時，把操作名稱放進 HttpContext.Items 的鍵。</summary>
    public const string RuntimeOperationKey = "audit.operation";

    /// <summary>動作寫入 HttpContext.Items 的變更摘要，成功時一併保存。</summary>
    public const string SummaryKey = "audit.summary";

    /// <summary>對象不在路由上時（新增的對象、請求內容指定的對象），動作把識別碼（Guid）或代碼（文字）放進 HttpContext.Items 的鍵。</summary>
    public const string TargetKey = "audit.target";

    /// <summary>只記錄被拒絕（401、403）的請求，用於正常查閱不需稽核的端點。</summary>
    public bool DeniedOnly { get; init; }

    public string Operation { get; } = operation;
    public string? Target { get; } = target;
}
