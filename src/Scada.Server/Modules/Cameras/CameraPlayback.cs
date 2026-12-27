using Scada.Server.Modules.Cameras.Streaming;
using System.Net;
using System.Text.RegularExpressions;

namespace Scada.Server.Modules.Cameras;

/// <summary>把轉發程式的 HLS 影像轉成 SCADA 的同源位址；只轉送檢查過的清單與片段。</summary>
internal sealed partial class CameraPlayback(IConfiguration configuration, IHttpClientFactory clients,
    CameraVideoOptions options)
{
    public const string Client = "camera-relay-playback";
    public const string AliasPolicy = "camera-view";

    public static string? PlaylistPath(string camera, IConfiguration configuration) =>
        ConfiguredPath(camera, configuration) is null ? null : $"/api/cameras/{camera}/index.m3u8";

    public string? PathOfAlias(string camera) => ConfiguredPath(camera, configuration);

    private static string? ConfiguredPath(string camera, IConfiguration configuration)
    {
        string? path = Alias().IsMatch(camera) ? configuration[$"CameraVideo:Streams:{camera}"] : null;
        return path is not null && Alias().IsMatch(path) ? path : null;
    }

    /// <summary>path 為轉發程式的路徑名稱，null 代表沒有這個攝影機；prefix 為對外位址的開頭。</summary>
    public async Task RelayAsync(string? path, string prefix, string asset, HttpContext context,
        CancellationToken cancellationToken)
    {
        if (!context.Request.IsHttps && (context.Connection.RemoteIpAddress is not { } remote || !IPAddress.IsLoopback(remote)))
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }

        string suffix = context.Request.QueryString.Value ?? "";
        if (path is null || !Asset().IsMatch(asset) || (suffix.Length != 0 && !PlaybackQuery(suffix)))
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }

        if (options.RelayPassword is null)
        {
            context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            return;
        }

        using HttpClient client = clients.CreateClient(Client);
        using CancellationTokenSource timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromSeconds(15));
        try
        {
            using HttpRequestMessage request = new(HttpMethod.Get, $"{path}/{asset}{suffix}");
            using HttpResponseMessage upstream = await client.SendAsync(request,
                HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            string? location = upstream.Headers.Location?.OriginalString;
            string expectedRedirect = $"/{path}/{asset}";
            if (upstream.StatusCode == HttpStatusCode.Found && suffix.Length == 0
                && location is not null && location.StartsWith(expectedRedirect, StringComparison.Ordinal)
                && PlaybackQuery(location[expectedRedirect.Length..]))
            {
                context.Response.Headers.CacheControl = "private, no-store";
                context.Response.Redirect($"{prefix}{asset}{location[expectedRedirect.Length..]}");
                return;
            }
            if (!upstream.IsSuccessStatusCode)
            {
                context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
                return;
            }

            context.Response.Headers.CacheControl = "private, no-store";
            context.Response.Headers.XContentTypeOptions = "nosniff";
            context.Response.Headers["Cross-Origin-Resource-Policy"] = "same-origin";
            if (asset.EndsWith(".m3u8", StringComparison.Ordinal))
            {
                await upstream.Content.LoadIntoBufferAsync(256 * 1024, timeout.Token);
                string playlist = await upstream.Content.ReadAsStringAsync(timeout.Token);
                if (!SafePlaylist(playlist))
                {
                    context.Response.StatusCode = StatusCodes.Status502BadGateway;
                    return;
                }
                context.Response.ContentType = "application/vnd.apple.mpegurl";
                await context.Response.WriteAsync(playlist, timeout.Token);
                return;
            }

            context.Response.ContentType = asset.EndsWith(".ts", StringComparison.Ordinal) ? "video/mp2t" : "video/mp4";
            context.Response.ContentLength = upstream.Content.Headers.ContentLength;
            await upstream.Content.CopyToAsync(context.Response.Body, timeout.Token);
        }
        catch (Exception error) when (error is HttpRequestException or IOException
            || error is OperationCanceledException && !cancellationToken.IsCancellationRequested)
        {
            if (context.Response.HasStarted)
            {
                context.Abort();
            }
            else
            {
                context.Response.ContentLength = null;
                context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            }
        }
    }

    private static bool SafePlaylist(string playlist)
    {
        if (!playlist.StartsWith("#EXTM3U", StringComparison.Ordinal)
            || playlist.Contains("://", StringComparison.Ordinal) || playlist.Contains('@'))
        {
            return false;
        }
        foreach (string raw in playlist.Split('\n'))
        {
            string line = raw.Trim();
            if (line.Length == 0)
            {
                continue;
            }
            if (!line.StartsWith('#') && !SafeAssetReference(line))
            {
                return false;
            }
            foreach (Match match in PlaylistUri().Matches(line))
            {
                if (!SafeAssetReference(match.Groups[1].Value))
                {
                    return false;
                }
            }
        }
        return true;
    }

    private static bool SafeAssetReference(string reference)
    {
        int query = reference.IndexOf('?');
        return query < 0 ? Asset().IsMatch(reference)
            : Asset().IsMatch(reference[..query]) && SessionQuery().IsMatch(reference[query..]);
    }

    private static bool PlaybackQuery(string value) => value == "?cookieCheck=1" || SessionQuery().IsMatch(value);

    [GeneratedRegex("\\A[a-zA-Z0-9_-]{1,80}\\z")]
    private static partial Regex Alias();

    [GeneratedRegex("\\A[a-zA-Z0-9_-]{1,128}\\.(m3u8|mp4|m4s|ts|mp)\\z")]
    private static partial Regex Asset();

    [GeneratedRegex("\\A\\?session=[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\\z")]
    private static partial Regex SessionQuery();

    [GeneratedRegex("URI=\"([^\"]*)\"")]
    private static partial Regex PlaylistUri();
}
