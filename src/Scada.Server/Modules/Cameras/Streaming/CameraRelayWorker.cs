using System.Text.Json;
using System.Threading.Channels;

namespace Scada.Server.Modules.Cameras.Streaming;

/// <summary>攝影機設定變更後通知同步；連續變更合併成一次。</summary>
internal sealed class CameraRelaySignal
{
    private readonly Channel<bool> changes = Channel.CreateBounded<bool>(
        new BoundedChannelOptions(1) { FullMode = BoundedChannelFullMode.DropWrite });

    public void Changed() => changes.Writer.TryWrite(true);

    /// <summary>等到有變更或時間到。</summary>
    public async Task WaitAsync(TimeSpan limit, CancellationToken token)
    {
        using CancellationTokenSource timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
        timeout.CancelAfter(limit);
        try
        {
            await changes.Reader.ReadAsync(timeout.Token);
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested)
        {
            // 時間到，做定期核對
        }
    }
}

/// <summary>
/// 以資料庫為準，讓轉發程式的路徑與攝影機設定一致。設定變更後立即核對，另外定期核對，
/// 因此轉發程式重新啟動、頁面或電梯連帶刪除攝影機都會自動跟上。
/// </summary>
internal sealed partial class CameraRelayWorker(IServiceScopeFactory scopes, MediaRelay relay, CameraRelaySignal signal,
    CameraPreviews previews, CameraVideoOptions options, ILogger<CameraRelayWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(10);
    private bool failing;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (options.RelayPassword is null)
        {
            return;
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await SyncAsync(stoppingToken);
                failing = false;
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                // 轉發程式停止期間每次都會失敗，只記錄第一次
                if (!failing)
                {
                    LogFailed(logger, error is HttpRequestException or JsonException or OperationCanceledException
                        ? null : error);
                }

                failing = true;
            }

            await signal.WaitAsync(Interval, stoppingToken);
        }
    }

    private async Task SyncAsync(CancellationToken token)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        CameraSourceReader sources = scope.ServiceProvider.GetRequiredService<CameraSourceReader>();
        // 先讀轉發程式再讀設定，核對途中新增的預覽才不會被當成多餘的刪掉
        Dictionary<string, string> current = await relay.PathsAsync(token);
        Dictionary<string, string> wanted = await sources.AllAsync(token);
        foreach ((Guid id, string address) in previews.Current())
        {
            wanted[MediaRelay.PathOf(id)] = address;
        }

        foreach (string name in current.Keys.Where(name => !wanted.ContainsKey(name)))
        {
            await relay.DeleteAsync(name, token);
        }

        foreach ((string name, string address) in wanted)
        {
            if (current.GetValueOrDefault(name) == address)
            {
                continue;
            }

            if (await sources.ReachesLocalAsync(address, token))
            {
                LogLocal(logger, name);
                continue;
            }

            await relay.PutAsync(name, address, token);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "無法同步攝影機到影像轉發程式，恢復後會自動重試。")]
    private static partial void LogFailed(ILogger logger, Exception? error);

    [LoggerMessage(Level = LogLevel.Warning, Message = "影像來源 {Name} 的主機名稱指向伺服器本機，未轉發。")]
    private static partial void LogLocal(ILogger logger, string name);
}
