using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Logging;
using Scada.Server.Deployment;

namespace Scada.Server.Tests.Deployment;

public sealed class WebFileCompressionTests : IAsyncLifetime, IDisposable
{
    private static readonly string Script = string.Concat(Enumerable.Repeat("export const name = 'SCADA';\n", 500));
    private readonly DirectoryInfo _root = Directory.CreateTempSubdirectory("scada-web-files-");
    private WebApplication? _app;
    private HttpClient? _client;

    public async Task InitializeAsync()
    {
        DirectoryInfo assets = _root.CreateSubdirectory("assets");
        await File.WriteAllTextAsync(Path.Combine(assets.FullName, "index-1.js"), Script);
        await File.WriteAllTextAsync(Path.Combine(assets.FullName, "styles-1.css"), Script);
        await File.WriteAllBytesAsync(Path.Combine(assets.FullName, "floor-1.png"), new byte[4096]);

        WebApplicationBuilder builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddWebFileCompression();
        _app = builder.Build();
        // 正式環境經外部入口使用 HTTPS
        _app.Use((context, next) =>
        {
            context.Request.Scheme = "https";
            return next(context);
        });
        _app.UseWebFileCompression();
        _app.UseStaticFiles(new StaticFileOptions { FileProvider = new PhysicalFileProvider(_root.FullName) });
        _app.MapGet("/api/sessions/current", () => Results.Text(Script, "text/javascript"));
        _app.MapGet("/hubs/realtime", () => Results.Text(Script, "text/javascript"));
        await _app.StartAsync();
        _client = new HttpClient(new HttpClientHandler { AutomaticDecompression = DecompressionMethods.None })
        {
            BaseAddress = new Uri(_app.Urls.Single())
        };
    }

    public async Task DisposeAsync()
    {
        if (_app is not null)
        {
            await _app.DisposeAsync();
        }
    }

    public void Dispose()
    {
        _client?.Dispose();
        _root.Delete(recursive: true);
    }

    [Theory]
    [InlineData("/assets/index-1.js")]
    [InlineData("/assets/styles-1.css")]
    public async Task WebScriptsAndStylesAreCompressedOverHttps(string path)
    {
        using HttpResponseMessage response = await GetAsync(path, "gzip, br");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("br", Assert.Single(response.Content.Headers.ContentEncoding));
        Assert.Contains("Accept-Encoding", response.Headers.Vary);
        await using Stream body = await response.Content.ReadAsStreamAsync();
        await using BrotliStream content = new(body, CompressionMode.Decompress);
        using StreamReader reader = new(content, Encoding.UTF8);
        Assert.Equal(Script, await reader.ReadToEndAsync());
    }

    [Theory]
    [InlineData("/api/sessions/current")]
    [InlineData("/hubs/realtime")]
    [InlineData("/assets/floor-1.png")]
    public async Task ApiRealtimeAndImagesAreNotCompressed(string path)
    {
        using HttpResponseMessage response = await GetAsync(path, "gzip, br");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Empty(response.Content.Headers.ContentEncoding);
    }

    [Fact]
    public async Task OriginalFileIsSentWithoutAcceptEncoding()
    {
        using HttpResponseMessage response = await GetAsync("/assets/index-1.js", null);

        Assert.Empty(response.Content.Headers.ContentEncoding);
        Assert.Equal(Script, await response.Content.ReadAsStringAsync());
    }

    private async Task<HttpResponseMessage> GetAsync(string path, string? encodings)
    {
        using HttpRequestMessage request = new(HttpMethod.Get, path);
        foreach (string encoding in encodings?.Split(", ") ?? [])
        {
            request.Headers.AcceptEncoding.Add(new StringWithQualityHeaderValue(encoding));
        }

        return await _client!.SendAsync(request);
    }
}
