using System.Net;

namespace Scada.Server.Deployment;

/// <summary>請求的來源：External 為經對外入口連入，這時位址不能用來判斷是否為內部。</summary>
internal sealed record RequestSource(IPAddress Address, bool External);

/// <summary>分辨請求是直接連到伺服器，還是經對外入口連入。</summary>
internal static class RequestOrigin
{
    private const string ExternalEntryKey = "scada-external-entry";

    /// <summary>經對外入口（通過共用金鑰）的請求一律視為外部，不看來源位址。</summary>
    public static void MarkExternal(HttpContext context) => context.Items[ExternalEntryKey] = true;

    /// <summary>
    /// 連線的來源；無法判斷時為 null。不讀取任何用戶端可自行帶入的標頭。
    /// </summary>
    public static RequestSource? SourceOf(HttpContext context)
    {
        if (context.Connection.RemoteIpAddress is not { } address)
        {
            return null;
        }
        return new(address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : address, context.Items.ContainsKey(ExternalEntryKey));
    }
}
