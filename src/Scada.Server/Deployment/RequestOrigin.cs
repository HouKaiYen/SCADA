using System.Net;

namespace Scada.Server.Deployment;

/// <summary>分辨請求是不是直接連到伺服器。免登入查看只考慮直接連入的來源位址。</summary>
internal static class RequestOrigin
{
    private const string ExternalEntryKey = "scada-external-entry";

    /// <summary>經對外入口（通過共用金鑰）的請求一律視為外部，不看來源位址。</summary>
    public static void MarkExternal(HttpContext context) => context.Items[ExternalEntryKey] = true;

    /// <summary>
    /// 連線的真實來源位址；經對外入口或無法判斷時為 null。不讀取任何用戶端可自行帶入的標頭。
    /// </summary>
    public static IPAddress? DirectSource(HttpContext context)
    {
        if (context.Items.ContainsKey(ExternalEntryKey) || context.Connection.RemoteIpAddress is not { } address)
        {
            return null;
        }
        return address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : address;
    }
}
