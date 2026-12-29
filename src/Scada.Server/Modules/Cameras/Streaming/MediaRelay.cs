using System.Net;
using System.Text.Json;

namespace Scada.Server.Modules.Cameras.Streaming;

/// <summary>轉發程式（MediaMTX）的控制介面；只管理 SCADA 建立的路徑，現場自行設定的路徑不動。</summary>
internal sealed class MediaRelay(IHttpClientFactory clients)
{
    public const string Client = "camera-relay-control";
    private const string Prefix = "scada-";
    private const int PageSize = 500;

    /// <summary>攝影機、電梯或預覽在轉發程式的路徑名稱。</summary>
    public static string PathOf(Guid id) => Prefix + id;

    /// <summary>目前由 SCADA 建立的路徑與來源。</summary>
    public async Task<Dictionary<string, string>> PathsAsync(CancellationToken token)
    {
        using HttpClient client = clients.CreateClient(Client);
        Dictionary<string, string> paths = [];
        int pages = 1;
        for (int page = 0; page < pages; page++)
        {
            using JsonDocument body = await client.GetFromJsonAsync<JsonDocument>(
                $"v3/config/paths/list?itemsPerPage={PageSize}&page={page}", token)
                ?? throw new HttpRequestException("影像轉發程式沒有回傳路徑清單。");
            pages = body.RootElement.GetProperty("pageCount").GetInt32();
            foreach (JsonElement item in body.RootElement.GetProperty("items").EnumerateArray())
            {
                if (item.GetProperty("name").GetString() is { } name && name.StartsWith(Prefix, StringComparison.Ordinal))
                {
                    paths[name] = item.GetProperty("source").GetString() ?? "";
                }
            }
        }

        return paths;
    }

    /// <summary>新增或更換來源；有人觀看時才連線到攝影機。</summary>
    public async Task PutAsync(string name, string source, CancellationToken token)
    {
        using HttpClient client = clients.CreateClient(Client);
        using HttpResponseMessage response = await client.PostAsJsonAsync($"v3/config/paths/replace/{name}",
            new { source, sourceOnDemand = true, rtspTransport = "tcp" }, token);
        response.EnsureSuccessStatusCode();
    }

    public async Task DeleteAsync(string name, CancellationToken token)
    {
        using HttpClient client = clients.CreateClient(Client);
        using HttpResponseMessage response = await client.DeleteAsync($"v3/config/paths/delete/{name}", token);
        if (response.StatusCode != HttpStatusCode.NotFound)
        {
            response.EnsureSuccessStatusCode();
        }
    }
}
