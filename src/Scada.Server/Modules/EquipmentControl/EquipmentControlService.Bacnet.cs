using System.IO.BACnet;
using System.Net.Sockets;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl;

/// <summary>BACnet 的控制寫入與交還（OpenSpec add-bacnet-objects 決策 6）。</summary>
internal sealed partial class EquipmentControlService
{
    /// <summary>交還設備自動控制的紀錄種類。</summary>
    internal const string ReleaseKind = "release";

    /// <summary>BACnet 的人工操作優先權：蓋過設備自己的排程，直到寫入 NULL 交還。</summary>
    private const byte WritePriority = 8;

    private sealed record BacnetTarget(EquipmentPoint Setting, PointDecodingRule Rule, BacnetDevice Device,
        BacnetPoint Object, bool HasStates)
        : DeviceTarget(Setting.PointId, Setting.EquipmentId, Rule, Setting.Pulse,
            Setting.FeedbackPointId ?? Setting.PointId, FeedbackTimeout(Setting), HasStates);

    private sealed record BacnetWrite(BacnetTarget Target, BacnetValue Value);

    /// <summary>可交還設備自動控制的點位：可控制且使用可寫入的 BACnet 物件。</summary>
    internal static async Task<Guid[]> ReleasablePointsAsync(ScadaDbContext database, Guid[] ids, CancellationToken token) =>
        [.. (await BacnetTargetsAsync(database, ids, token)).Keys];

    private static async Task<Dictionary<Guid, BacnetTarget>> BacnetTargetsAsync(ScadaDbContext database, Guid[] ids,
        CancellationToken token)
    {
        List<(EquipmentPoint Setting, PointDecodingRule Rule, bool HasStates)> settings = await WritableSettingsAsync(database, ids, token);
        Guid[] starts = [.. settings.Select(item => item.Rule.Sources[0]).Distinct()];
        var locations = (await (
            from point in database.Set<Point>().AsNoTracking()
            join item in database.Set<BacnetPoint>().AsNoTracking() on point.Id equals item.PointId
            join device in database.Set<BacnetDevice>().AsNoTracking() on point.DeviceId equals device.DeviceId
            where starts.Contains(point.Id) && point.Enabled
            select new { point.Id, item, device }).ToListAsync(token))
            .Where(location => BacnetObjects.ByType(location.item.ObjectType)?.Writable == true)
            .ToDictionary(location => location.Id);
        return settings.Where(item => locations.ContainsKey(item.Rule.Sources[0])).ToDictionary(item => item.Setting.PointId,
            item =>
            {
                var location = locations[item.Rule.Sources[0]];
                return new BacnetTarget(item.Setting, item.Rule, location.device, location.item, item.HasStates);
            });
    }

    private static BacnetWrite? EncodeBacnet(BacnetTarget target, bool release, double value)
    {
        BacnetValue? encoded = release
            ? new BacnetValue(BacnetApplicationTags.BACNET_APPLICATION_TAG_NULL, null)
            : BacnetControlEncoder.Encode(target.Rule, value);
        return encoded is { } written ? new BacnetWrite(target, written) : null;
    }

    /// <summary>只送出一次；設備回錯誤、沒有回應或送不出時如實記錄為寫入失敗。</summary>
    private async Task WriteBacnetAsync(ScadaDbContext database, Prepared item, CancellationToken token)
    {
        BacnetWrite write = item.Bacnet!;
        BacnetTarget target = write.Target;
        try
        {
            await Task.Run(() => bacnet.Write(target.Device, target.Object, write.Value, WritePriority, token), token);
        }
        catch (Exception error) when (error is IOException or TimeoutException or SocketException
            || error.GetType() == typeof(Exception))
        {
            item.Audit.Outcome = "failed";
            item.Audit.Reason = ControlReasons.WriteFailed;
            return;
        }

        item.Audit.ExecutedAt = clock.GetUtcNow();
        item.Audit.Outcome = "written";
        // 交還後的值由設備自己決定，沒有可確認的目標值
        if (item.Audit.TargetKind == ReleaseKind)
        {
            return;
        }

        await database.SaveChangesAsync(token);
        await ConfirmAsync(database, item.Audit, target, token);
    }
}
