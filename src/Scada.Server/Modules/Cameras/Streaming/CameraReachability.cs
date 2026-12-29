using System.Collections.Concurrent;
using System.Net.Sockets;

namespace Scada.Server.Modules.Cameras.Streaming;

/// <summary>攝影機目前是否連得上；轉發程式只在有人觀看時連線，因此另外以連接埠判斷。</summary>
internal sealed class CameraReachability
{
    private readonly ConcurrentDictionary<string, bool> states = new();

    /// <summary>尚未檢查，或協定無法判斷（SRT）時為 null。</summary>
    public bool? Of(Guid id) => states.TryGetValue(MediaRelay.PathOf(id), out bool online) ? online : null;

    public void Report(string name, bool online) => states[name] = online;

    /// <summary>移除已刪除或改為無法判斷的攝影機。</summary>
    public void Keep(IReadOnlyCollection<string> names)
    {
        foreach (string name in states.Keys.Except(names))
        {
            states.TryRemove(name, out _);
        }
    }
}

/// <summary>定期試連每台攝影機的連接埠，不讀取影像。</summary>
internal sealed partial class CameraReachabilityWorker(IServiceScopeFactory scopes, CameraReachability reachability,
    TimeProvider clock, ILogger<CameraReachabilityWorker> logger) : BackgroundService
{
    private const int Parallel = 16;
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(20);
    private static readonly TimeSpan ConnectLimit = TimeSpan.FromSeconds(3);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using PeriodicTimer timer = new(Interval, clock);
        do
        {
            try
            {
                await CheckAsync(stoppingToken);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                LogFailed(logger, error);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task CheckAsync(CancellationToken token)
    {
        Dictionary<string, (string Host, int Port)> targets = [];
        await using (AsyncServiceScope scope = scopes.CreateAsyncScope())
        {
            CameraSourceReader sources = scope.ServiceProvider.GetRequiredService<CameraSourceReader>();
            foreach ((string name, string address) in await sources.AllAsync(token))
            {
                if (VideoAddress.TcpTarget(address) is { } target && !await sources.ReachesLocalAsync(address, token))
                {
                    targets[name] = target;
                }
            }
        }

        reachability.Keep(targets.Keys);
        await System.Threading.Tasks.Parallel.ForEachAsync(targets,
            new ParallelOptions { MaxDegreeOfParallelism = Parallel, CancellationToken = token },
            async (item, cancellation) => reachability.Report(item.Key, await ConnectsAsync(item.Value, cancellation)));
    }

    private static async Task<bool> ConnectsAsync((string Host, int Port) target, CancellationToken token)
    {
        using CancellationTokenSource limit = CancellationTokenSource.CreateLinkedTokenSource(token);
        limit.CancelAfter(ConnectLimit);
        try
        {
            using TcpClient client = new();
            await client.ConnectAsync(target.Host, target.Port, limit.Token);
            return true;
        }
        catch (Exception error) when (error is SocketException || (error is OperationCanceledException && !token.IsCancellationRequested))
        {
            return false;
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "無法檢查攝影機連線狀態，稍後重試。")]
    private static partial void LogFailed(ILogger logger, Exception error);
}
