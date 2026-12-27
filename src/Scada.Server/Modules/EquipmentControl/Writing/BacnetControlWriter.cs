using Scada.Server.Modules.Communication.Bacnet;
using System.IO.BACnet;
using System.Net.Sockets;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl.Targets;
using Scada.Server.Modules.EquipmentControl.ValueEncoding;

namespace Scada.Server.Modules.EquipmentControl.Writing;

/// <summary>BACnet 的控制寫入與交還（OpenSpec add-bacnet-objects 決策 6）。</summary>
internal sealed class BacnetControlWriter(BacnetDriver bacnet, FeedbackConfirmation confirmation, TimeProvider clock)
{
    /// <summary>BACnet 的人工操作優先權：蓋過設備自己的排程，直到寫入 NULL 交還。</summary>
    private const byte WritePriority = 8;

    public static BacnetWrite? EncodeBacnet(BacnetTarget target, bool release, double value)
    {
        BacnetValue? encoded = release
            ? new BacnetValue(BacnetApplicationTags.BACNET_APPLICATION_TAG_NULL, null)
            : BacnetControlEncoder.Encode(target.Rule, value);
        return encoded is { } written ? new BacnetWrite(target, written) : null;
    }

    /// <summary>只送出一次；設備回錯誤、沒有回應或送不出時如實記錄為寫入失敗。</summary>
    public async Task WriteBacnetAsync(ScadaDbContext database, Prepared item, CancellationToken token)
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
        if (item.Audit.TargetKind == EquipmentControlService.ReleaseKind)
        {
            return;
        }

        await database.SaveChangesAsync(token);
        await confirmation.ConfirmAsync(database, item.Audit, target, token);
    }
}
