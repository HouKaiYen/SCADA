using System.Text.Json;

namespace Scada.Server.Modules.Audit;

/// <summary>稽核紀錄中來自請求的欄位處理：瀏覽器資訊長度限制與執行者選擇。</summary>
internal static class AuditRequestDetails
{
    public const int UserAgentLength = 512;
    public const int SourceIpLength = 45;
    public const int ActorLength = 256;

    /// <summary>登入端點把使用者輸入的帳號放進 HttpContext.Items 的鍵；密碼不得放入。</summary>
    public const string LoginNameKey = "audit.login-name";

    /// <summary>登入請求本文上限；超過就不讀取帳號（被速率限制時動作尚未執行，需由此補記輸入的帳號）。</summary>
    public const int LoginBodyLimit = 4096;

    /// <summary>
    /// 速率限制在動作之前拒絕登入時，從請求本文讀出使用者輸入的帳號供稽核記錄；只取 username，不讀取或保存密碼。
    /// 本文過大、格式錯誤或沒有帳號時回傳 null。
    /// </summary>
    public static async Task<string?> ReadLoginNameAsync(HttpRequest request, CancellationToken cancellationToken)
    {
        if (request.ContentLength is not > 0 or > LoginBodyLimit)
        {
            return null;
        }

        request.EnableBuffering(LoginBodyLimit, LoginBodyLimit);
        try
        {
            using JsonDocument document = await JsonDocument.ParseAsync(request.Body, cancellationToken: cancellationToken);
            return document.RootElement.ValueKind == JsonValueKind.Object
                && document.RootElement.EnumerateObject().FirstOrDefault(property =>
                    string.Equals(property.Name, "username", StringComparison.OrdinalIgnoreCase)) is { Value.ValueKind: JsonValueKind.String } username
                ? username.Value.GetString() : null;
        }
        catch (JsonException)
        {
            return null;
        }
        finally
        {
            request.Body.Position = 0;
        }
    }

    /// <summary>只用連線的遠端位址，不採信用戶端自帶的 X-Forwarded-For。</summary>
    public static string? SourceIpOf(HttpContext context) =>
        context.Connection.RemoteIpAddress is { } address
            ? (address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : address).ToString() : null;

    public static string? LimitUserAgent(string? userAgent) =>
        string.IsNullOrEmpty(userAgent) ? null : userAgent.Length <= UserAgentLength ? userAgent : userAgent[..UserAgentLength];

    /// <summary>登入請求優先記錄使用者輸入的帳號（帳號不存在或密碼錯誤時尚無身分）。</summary>
    public static string ChooseActor(string? typedLoginName, string? authenticatedName)
    {
        string? name = string.IsNullOrEmpty(typedLoginName) ? authenticatedName : typedLoginName;
        return string.IsNullOrEmpty(name) ? "anonymous" : name.Length <= ActorLength ? name : name[..ActorLength];
    }
}
