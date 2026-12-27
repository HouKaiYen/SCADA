using Scada.Server.Modules.Acquisition.History;
using Scada.Server.Modules.Equipment.PointSettings;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.Arming;
using Scada.Server.Modules.EquipmentControl.Targets;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Screens;

/// <summary>
/// 監控畫面的資料快照：一個畫面上有哪些設備與點位（不含通訊位址）以及各點位目前的讀值，以及提供警報開關的點位的開關狀態。
/// 內容由 <see cref="IContentScreenResolver"/> 依畫面識別算出。
/// </summary>
internal sealed class ScreenSnapshotService(ScadaDbContext database, EquipmentPointReader equipmentPoints,
    PointArmingReader pointArming, PointDecodingService decoding)
{
    private sealed record SampleRow(Guid PointId, bool Enabled, PointSample? Sample);

    /// <summary><paramref name="only"/> 有值時為訪客，只含這些子系統的設備。訪客不帶警報開關的下一次排程：該排程可能包含未開放子系統的設備。</summary>
    public async Task<object> ReadAsync(string screen, PageContent content, string[]? only, CancellationToken token)
    {
        // 完整顯示的設備即使沒有點位也要列出
        Guid[] equipmentIds = [.. content.Equipment.Union(content.Points.Keys)];
        Guid[] pointIds = content.PointIds();
        List<EquipmentItem> items = await database.Set<EquipmentItem>().AsNoTracking()
            .Where(item => equipmentIds.Contains(item.Id))
            .OrderBy(item => item.Name).ThenBy(item => item.Id).ToListAsync(token);

        object[] equipment = await equipmentPoints.MonitoringViewsAsync([.. items.Select(item =>
            (item, content.Equipment.Contains(item.Id) ? null : content.Points[item.Id]))], token);

        IQueryable<PointSample> samples = LatestSamples.Of(database, pointIds);
        List<SampleRow> readings = await database.Set<Point>().AsNoTracking().Where(point => pointIds.Contains(point.Id))
            .Select(point => new SampleRow(point.Id, point.Enabled, samples.SingleOrDefault(item => item.PointId == point.Id))).ToListAsync(token);

        IReadOnlyDictionary<Guid, string> bits = await decoding.UndefinedCombinationsAsync(
            [.. readings.Where(item => item.Enabled && item.Sample?.Quality == PointDecoder.Indeterminate)
                .Select(item => item.PointId)], token);

        ArmingState[] arming = [.. (await pointArming.ReadAsync(equipmentIds, token)).Where(item => pointIds.Contains(item.PointId))];
        // 訪客不能控制，不需要知道哪些點位可交還
        Guid[] releasable = only is null
            ? await ControlTargetReader.ReleasablePointsAsync(database, pointIds, token) : [];
        return new
        {
            screen,
            releasablePointIds = releasable,
            equipment,
            placedEquipmentIds = content.PlacedEquipment,
            placedPointIds = content.PlacedPoints,
            arming = only is null ? arming : [.. arming.Select(item => item with { Next = null })],
            samples = readings.Select(item => new
            {
                item.PointId,
                value = item.Enabled ? item.Sample?.Value : null,
                sampledAt = item.Sample?.SampledAt,
                version = item.Sample?.Version,
                quality = item.Enabled ? item.Sample?.Quality ?? "noData" : "disabled",
                bits = bits.GetValueOrDefault(item.PointId)
            })
        };
    }
}
