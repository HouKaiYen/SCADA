using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Equipment.AlarmSettings;

/// <summary>攝影機手動調整與資料列之間的轉換；沒有任何調整時不存資料列、讀出為空值。</summary>
internal static class AlarmCameraStore
{
    public static void Add(ScadaDbContext database, Guid equipmentId, AlarmCameras? cameras)
    {
        if (cameras is null)
        {
            return;
        }
        database.AddRange(cameras.Include!.Select(id => new EquipmentAlarmCamera(equipmentId, id, true))
            .Concat(cameras.Exclude!.Select(id => new EquipmentAlarmCamera(equipmentId, id, false))));
    }

    /// <summary>只改追蹤中的資料列，與設備的其他變更在同一次儲存生效。</summary>
    public static async Task ReplaceAsync(ScadaDbContext database, Guid equipmentId, AlarmCameras? cameras,
        CancellationToken token)
    {
        Dictionary<string, bool> wanted = (cameras?.Include ?? []).Select(id => (Id: id, Included: true))
            .Concat((cameras?.Exclude ?? []).Select(id => (Id: id, Included: false)))
            .ToDictionary(camera => camera.Id, camera => camera.Included);
        foreach (EquipmentAlarmCamera stored in await database.Set<EquipmentAlarmCamera>()
            .Where(camera => camera.EquipmentId == equipmentId).ToListAsync(token))
        {
            if (wanted.Remove(stored.CameraId, out bool included))
            {
                database.Entry(stored).CurrentValues.SetValues(stored with { Included = included });
            }
            else
            {
                database.Remove(stored);
            }
        }
        database.AddRange(wanted.Select(camera => new EquipmentAlarmCamera(equipmentId, camera.Key, camera.Value)));
    }

    public static async Task<AlarmCameras?> ReadAsync(ScadaDbContext database, Guid equipmentId, CancellationToken token) =>
        (await ReadAsync(database, [equipmentId], token)).GetValueOrDefault(equipmentId);

    public static async Task<Dictionary<Guid, AlarmCameras>> ReadAsync(ScadaDbContext database, Guid[] equipmentIds,
        CancellationToken token)
    {
        List<EquipmentAlarmCamera> rows = await database.Set<EquipmentAlarmCamera>().AsNoTracking()
            .Where(camera => equipmentIds.Contains(camera.EquipmentId)).OrderBy(camera => camera.CameraId)
            .ToListAsync(token);
        return rows.GroupBy(camera => camera.EquipmentId).ToDictionary(group => group.Key, group => new AlarmCameras(
            [.. group.Where(camera => camera.Included).Select(camera => camera.CameraId)],
            [.. group.Where(camera => !camera.Included).Select(camera => camera.CameraId)]));
    }
}
