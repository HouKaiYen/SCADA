namespace Scada.Server.Modules.Audit;

/// <summary>稽核紀錄中來自請求的欄位處理：瀏覽器資訊長度限制與執行者選擇。</summary>
internal static class AuditRequestDetails
{
    public const int UserAgentLength = 512;
    public const int SourceIpLength = 45;
    public const int ActorLength = 256;

    /// <summary>登入端點把使用者輸入的帳號放進 HttpContext.Items 的鍵；密碼不得放入。</summary>
    public const string LoginNameKey = "audit.login-name";

    public static string? LimitUserAgent(string? userAgent) =>
        string.IsNullOrEmpty(userAgent) ? null : userAgent.Length <= UserAgentLength ? userAgent : userAgent[..UserAgentLength];

    /// <summary>登入請求優先記錄使用者輸入的帳號（帳號不存在或密碼錯誤時尚無身分）。</summary>
    public static string ChooseActor(string? typedLoginName, string? authenticatedName)
    {
        string? name = string.IsNullOrEmpty(typedLoginName) ? authenticatedName : typedLoginName;
        return string.IsNullOrEmpty(name) ? "anonymous" : name.Length <= ActorLength ? name : name[..ActorLength];
    }
}
