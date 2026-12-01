using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.RegularExpressions;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Graphics;

internal static partial class CameraStream
{
    private const string RelayUser = "scada-relay";
    public const string ViewPolicy = "camera-view";

    public static void AddCameraStream(this IServiceCollection services)
    {
        services.AddAuthorizationBuilder().AddPolicy(ViewPolicy,
            policy => policy.RequireRole(AccountsModule.Administrator, "engineer", "operator"));
        services.AddHttpClient(nameof(CameraStream), (provider, client) =>
        {
            int port = provider.GetRequiredService<IConfiguration>().GetValue("CameraVideo:LocalHlsPort", 8888);
            client.BaseAddress = new UriBuilder(Uri.UriSchemeHttp, "127.0.0.1", port).Uri;
            client.Timeout = System.Threading.Timeout.InfiniteTimeSpan;
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            UseProxy = false
        });
    }

    public static void MapCameraStream(this WebApplication app) =>
        app.MapGet("/api/cameras/{camera}/{asset}", RelayAsync)
            .RequireAuthorization(ViewPolicy);

    public static string? PlaylistPath(string camera, IConfiguration configuration) =>
        ConfiguredPath(camera, configuration) is null ? null : $"/api/cameras/{camera}/index.m3u8";

    private static string? ConfiguredPath(string camera, IConfiguration configuration)
    {
        string? path = Alias().IsMatch(camera) ? configuration[$"CameraVideo:Streams:{camera}"] : null;
        return path is not null && Alias().IsMatch(path) ? path : null;
    }

    private static async Task RelayAsync(string camera, string asset, IConfiguration configuration,
        IHttpClientFactory clients, HttpContext context, CancellationToken cancellationToken)
    {
        if (!context.Request.IsHttps && (context.Connection.RemoteIpAddress is not { } remote || !IPAddress.IsLoopback(remote)))
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }

        string? path = ConfiguredPath(camera, configuration);
        string suffix = context.Request.QueryString.Value ?? "";
        if (path is null || !Asset().IsMatch(asset) || (suffix.Length != 0 && !PlaybackQuery(suffix)))
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }

        string? relayPassword = configuration["CameraVideo:RelayPassword"];
        if (relayPassword is not { Length: >= 32 and <= 128 } || relayPassword.Any(char.IsWhiteSpace))
        {
            context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            return;
        }

        using HttpClient client = clients.CreateClient(nameof(CameraStream));
        using CancellationTokenSource timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromSeconds(15));
        try
        {
            using HttpRequestMessage request = new(HttpMethod.Get, $"{path}/{asset}{suffix}");
            request.Headers.Authorization = new AuthenticationHeaderValue("Basic",
                Convert.ToBase64String(Encoding.UTF8.GetBytes($"{RelayUser}:{relayPassword}")));
            using HttpResponseMessage upstream = await client.SendAsync(request,
                HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            string? location = upstream.Headers.Location?.OriginalString;
            string expectedRedirect = $"/{path}/{asset}";
            if (upstream.StatusCode == HttpStatusCode.Found && suffix.Length == 0
                && location is not null && location.StartsWith(expectedRedirect, StringComparison.Ordinal)
                && PlaybackQuery(location[expectedRedirect.Length..]))
            {
                context.Response.Headers.CacheControl = "private, no-store";
                context.Response.Redirect($"/api/cameras/{camera}/{asset}{location[expectedRedirect.Length..]}");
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
