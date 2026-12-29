namespace Scada.Server.Deployment;

/// <summary>
/// 瀏覽器安全標頭：即使畫面有漏洞讓外部文字混進網頁，也不執行混入的程式、不連到其他網站，也不能被別的網站嵌入。
/// </summary>
internal static class SecurityHeaders
{
    /// <summary>
    /// 樣式允許行內（圖表提示與圖面位置用行內樣式）；程式一律只能來自本站檔案。
    /// 圖片的 data、blob 供圖檔上傳前預覽，影音的 blob 供攝影機播放。
    /// </summary>
    internal const string ContentPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        + "img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; font-src 'self' data:; "
        + "connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

    public static void UseSecurityHeaders(this IApplicationBuilder app) => app.Use(static (context, next) =>
    {
        IHeaderDictionary headers = context.Response.Headers;
        headers.ContentSecurityPolicy = ContentPolicy;
        headers.XContentTypeOptions = "nosniff";
        headers["Referrer-Policy"] = "same-origin";
        return next(context);
    });
}
