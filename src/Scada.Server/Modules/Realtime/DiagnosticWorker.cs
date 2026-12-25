using System.Text.Json.Serialization;
using Microsoft.AspNetCore.SignalR;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Screens;
using Connection = Scada.Server.Modules.Realtime.RealtimeSubscriptions.Connection;

namespace Scada.Server.Modules.Realtime;

/// <summary>
/// 有連線訂閱 <c>diagnostic:</c> 畫面時，每 3 秒讀取訂閱中模組與 BACnet 設備的位址原始值（未啟用位址做診斷讀取、
/// 已啟用位址取採集快取），只把該連線尚未收到或有變化的位址以 <c>ModuleReadingsChanged</c> 推送。
/// 沒有訂閱者時不讀取設備。
/// </summary>
internal sealed partial class DiagnosticWorker(IHubContext<RealtimeHub> hub, RealtimeSubscriptions subscriptions,
    AccountSessions sessions, IServiceScopeFactory scopes, TimeProvider clock, ILogger<DiagnosticWorker> logger)
    : BackgroundService
{
    private sealed record Viewer(string Id, Connection Connection, IReadOnlyList<Guid> Modules);

    private sealed record Change(
        Guid AddressId,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Value,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ReadingFault? Fault);

    private readonly Dictionary<string, (Connection Connection, Dictionary<Guid, Change> Addresses)> sent = [];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using PeriodicTimer timer = new(TimeSpan.FromSeconds(3), clock);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await PublishAsync(stoppingToken);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                LogPublishFailed(logger, error);
            }
        }
    }

    private async Task PublishAsync(CancellationToken token)
    {
        Viewer[] viewers = [.. subscriptions.Connections
            .Where(item => sessions.IsActive(item.Value.Principal) && item.Value.Principal.IsInRole(AccountsModule.Engineer))
            .Select(item => (item.Key, item.Value, Modules: DiagnosticScreen.Modules(item.Value.Screen)))
            .Where(item => item.Modules is not null)
            .Select(item => new Viewer(item.Key, item.Value, item.Modules!))];
        // 取消或改訂閱的連線重新開始，下次先送目前全部讀值
        foreach (string gone in sent.Keys.Where(id => !viewers.Any(viewer =>
            viewer.Id == id && ReferenceEquals(viewer.Connection, sent[id].Connection))).ToArray())
        {
            sent.Remove(gone);
        }

        foreach (Guid module in viewers.SelectMany(viewer => viewer.Modules).Distinct().ToArray())
        {
            // 讀取前再確認還有人在看：前面模組讀取較久時，可能已經收起
            Viewer[] watching = [.. viewers.Where(viewer =>
                viewer.Modules.Contains(module) && subscriptions.IsCurrent(viewer.Id, viewer.Connection))];
            if (watching.Length == 0)
            {
                continue;
            }

            try
            {
                await PublishModuleAsync(module, watching, token);
            }
            catch (Exception error) when (!token.IsCancellationRequested)
            {
                LogPublishFailed(logger, error);
            }
        }
    }

    private async Task PublishModuleAsync(Guid module, Viewer[] watching, CancellationToken token)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        IReadOnlyList<AddressReading>? readings = null;
        foreach (IModuleReadings source in scope.ServiceProvider.GetServices<IModuleReadings>())
        {
            readings ??= await source.ReadAsync(module, token);
        }

        if (readings is null)
        {
            return;
        }

        Change[] current = [.. readings.Select(reading => new Change(reading.AddressId, reading.Value, reading.Fault))];
        DateTime readAt = clock.GetUtcNow().UtcDateTime;
        foreach (Viewer viewer in watching)
        {
            if (!sent.TryGetValue(viewer.Id, out (Connection Connection, Dictionary<Guid, Change> Addresses) last))
            {
                last = (viewer.Connection, []);
            }

            Change[] changes = [.. current.Where(change => last.Addresses.GetValueOrDefault(change.AddressId) != change)];
            if (changes.Length == 0 || !sessions.IsActive(viewer.Connection.Principal)
                || !subscriptions.IsCurrent(viewer.Id, viewer.Connection))
            {
                continue;
            }

            using CancellationTokenSource timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeout.CancelAfter(TimeSpan.FromSeconds(2));
            await hub.Clients.Client(viewer.Id)
                .SendAsync("ModuleReadingsChanged", new { moduleId = module, readAt, changes }, timeout.Token);
            foreach (Change change in changes)
            {
                last.Addresses[change.AddressId] = change;
            }

            sent[viewer.Id] = last;
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not send diagnostic module readings.")]
    private static partial void LogPublishFailed(ILogger logger, Exception error);
}
