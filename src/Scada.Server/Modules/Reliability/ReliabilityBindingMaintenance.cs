using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Reliability;

/// <summary>
/// 設定表沒有設備欄位：設備的設定由點位所屬設備判斷，沒有所屬設備的點位以通訊裝置為單位。
/// 點位移除後需重新選擇的設定，以「運轉與過載為同一訊號」記錄（正常儲存不允許），在此集中維護。
/// </summary>
internal static class ReliabilityBindingMaintenance
{
    internal sealed class Owned
    {
        public required ReliabilityBinding Binding { get; init; }
        public Guid? EquipmentId { get; init; }
    }

    public static bool NeedsReselection(ReliabilityBinding binding) =>
        binding.OperatingPointId == binding.FaultPointId && binding.OperatingValue == binding.FaultValue;

    /// <summary>全部設定版本與其所屬設備。</summary>
    public static IQueryable<Owned> OwnedBindings(ScadaDbContext database) =>
        from binding in database.Set<ReliabilityBinding>().AsNoTracking()
        join point in database.Set<EquipmentPoint>() on binding.OperatingPointId equals point.PointId into points
        from point in points.DefaultIfEmpty()
        select new Owned { Binding = binding, EquipmentId = point == null ? null : point.EquipmentId };

    /// <summary>
    /// 移除設備點位前呼叫（呼叫端負責交易）：刪除用到這些點位的版本及更早的版本（歷史讀值一併刪除，無法再累計）。
    /// 目前設定受影響且仍有一個點位時，留下需重新選擇的紀錄。
    /// </summary>
    public static async Task RemovePointsAsync(ScadaDbContext database, Guid[] pointIds, DateTime now,
        CancellationToken token)
    {
        List<Guid> affected = await OwnedBindings(database)
            .Where(owned => owned.EquipmentId != null && (pointIds.Contains(owned.Binding.OperatingPointId)
                || pointIds.Contains(owned.Binding.FaultPointId)))
            .Select(owned => owned.EquipmentId!.Value).Distinct().ToListAsync(token);
        foreach (Guid equipmentId in affected)
        {
            List<ReliabilityBinding> revisions = await OwnedBindings(database)
                .Where(owned => owned.EquipmentId == equipmentId).Select(owned => owned.Binding).ToListAsync(token);
            bool Uses(ReliabilityBinding binding) =>
                pointIds.Contains(binding.OperatingPointId) || pointIds.Contains(binding.FaultPointId);
            DateTime cutoff = revisions.Where(Uses).Max(binding => binding.EffectiveAt);
            ReliabilityBinding latest = revisions.MaxBy(binding => binding.EffectiveAt)!;
            foreach (ReliabilityBinding revision in revisions.Where(binding => binding.EffectiveAt <= cutoff))
            {
                await database.Set<ReliabilityBinding>()
                    .Where(binding => binding.DeviceId == revision.DeviceId && binding.EffectiveAt == revision.EffectiveAt)
                    .ExecuteDeleteAsync(token);
            }

            (Guid PointId, double Value)[] survivors =
            [
                .. new[] { (latest.OperatingPointId, latest.OperatingValue), (latest.FaultPointId, latest.FaultValue) }
                    .Where(signal => !pointIds.Contains(signal.Item1)),
            ];
            if (latest.EffectiveAt == cutoff && survivors.Length > 0)
            {
                (Guid pointId, double value) = survivors[0];
                Guid deviceId = await database.Set<Point>().Where(point => point.Id == pointId)
                    .Select(point => point.DeviceId).SingleAsync(token);
                await database.Database.ExecuteSqlAsync($"""
                    INSERT INTO scada_reliability_bindings
                        (device_id, effective_at, operating_point_id, operating_value, fault_point_id, fault_value, valid_for_seconds)
                    VALUES ({deviceId}, {now}, {pointId}, {value}, {pointId}, {value}, {latest.ValidForSeconds})
                    """, token);
            }
        }
    }

    /// <summary>點位改接其他通訊裝置後，讓設定跟著目前的裝置，原裝置才可刪除。</summary>
    public static Task FollowDevicesAsync(ScadaDbContext database, Guid[] pointIds, CancellationToken token) =>
        database.Database.ExecuteSqlAsync($"""
            UPDATE scada_reliability_bindings AS binding SET device_id = point.device_id
            FROM scada_points AS point
            WHERE point.id = binding.operating_point_id AND point.id = ANY({pointIds})
                AND binding.device_id <> point.device_id
            """, token);
}
