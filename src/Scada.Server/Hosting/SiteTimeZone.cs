namespace Scada.Server.Hosting;

internal static class SiteTimeZone
{
    /// <summary>案場時區（設定 Site:TimeZone，預設 Asia/Taipei）。</summary>
    public static TimeZoneInfo From(IConfiguration configuration)
    {
        string id = configuration["Site:TimeZone"] is { Length: > 0 } configured ? configured : "Asia/Taipei";
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById(id);
        }
        catch (Exception error) when (error is TimeZoneNotFoundException or InvalidTimeZoneException)
        {
            throw new InvalidOperationException($"Site:TimeZone '{id}' is not a known time zone.", error);
        }
    }
}
