using System.IO.Compression;
using Microsoft.AspNetCore.ResponseCompression;

namespace Scada.Server.Deployment;

/// <summary>
/// 只壓縮網頁程式與樣式（/assets）。登入後的 API 回應含使用者資料，經 HTTPS 壓縮會有 BREACH 風險，
/// 即時連線與攝影機影音也不適合壓縮，因此這些網址不經過壓縮。
/// </summary>
public static class WebFileCompression
{
    public static IServiceCollection AddWebFileCompression(this IServiceCollection services)
    {
        services.AddResponseCompression(options =>
        {
            // 套用範圍只有 /assets，內容對所有人都相同，HTTPS 下可安全壓縮
            options.EnableForHttps = true;
            options.Providers.Add<BrotliCompressionProvider>();
            options.Providers.Add<GzipCompressionProvider>();
            options.MimeTypes = ["text/javascript", "text/css", "image/svg+xml"];
        });
        services.Configure<BrotliCompressionProviderOptions>(options => options.Level = CompressionLevel.Optimal);
        services.Configure<GzipCompressionProviderOptions>(options => options.Level = CompressionLevel.Optimal);
        return services;
    }

    /// <summary>須放在 UseStaticFiles 之前。</summary>
    public static IApplicationBuilder UseWebFileCompression(this IApplicationBuilder app)
    {
        return app.UseWhen(
            context => context.Request.Path.StartsWithSegments("/assets"),
            assets => assets.UseResponseCompression());
    }
}
