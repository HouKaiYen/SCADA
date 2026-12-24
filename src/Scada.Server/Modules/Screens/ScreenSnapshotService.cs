using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Screens;

/// <summary>
/// 監控畫面的資料快照：一個畫面上有哪些設備與點位（不含通訊位址）以及各點位目前的讀值，以及提供警報開關的點位的開關狀態。
/// 畫面識別目前支援子系統頁面 <c>page:{子系統代碼}:{頁面識別碼}</c>。
/// </summary>
internal sealed partial class ScreenSnapshotService(ScadaDbContext database, PageContentReader contents, EquipmentPointService equipmentPoints,
    PointArmingReader pointArming, PointDecodingService decoding)
{
    private sealed record SampleRow(Guid PointId, bool Enabled, PointSample? Sample);

    /// <summary>解析畫面識別；不是子系統頁面時回傳 false。</summary>
    internal static bool TryParsePage(string screen, out string subsystemId, out Guid pageId)
    {
        subsystemId = "";
        pageId = Guid.Empty;
        Match match = PageScreen().Match(screen);
        if (!match.Success || !Guid.TryParse(match.Groups[2].Value, out pageId))
        {
            return false;
        }
        subsystemId = match.Groups[1].Value;
        return true;
    }

    /// <summary><paramref name="only"/> 有值時為訪客，只含這些子系統的設備。訪客不帶警報開關的下一次排程：該排程可能包含未開放子系統的設備。</summary>
    public async Task<OperationResult> PageSnapshotAsync(string screen, string subsystemId, Guid pageId, string[]? only,
        CancellationToken token)
    {
        if (!await database.Set<SiteSubsystemPage>().AnyAsync(link => link.SubsystemId == subsystemId && link.PageId == pageId, token))
        {
            return OperationResult.Missing;
        }

        PageContent content = await contents.ReadAsync(subsystemId, pageId, only, token);
        // 完整顯示的設備即使沒有點位也要列出
        Guid[] equipmentIds = [.. content.Equipment.Union(content.Points.Keys)];
        Guid[] pointIds = [.. content.Points.Values.SelectMany(points => points)];
        List<EquipmentItem> items = await database.Set<EquipmentItem>().AsNoTracking()
            .Where(item => equipmentIds.Contains(item.Id))
            .OrderBy(item => item.Name).ThenBy(item => item.Id).ToListAsync(token);

        List<object> equipment = [];
        foreach (EquipmentItem item in items)
        {
            equipment.Add(await equipmentPoints.MonitoringViewAsync(item,
                content.Equipment.Contains(item.Id) ? null : content.Points[item.Id], token));
        }

        DbSet<PointSample> samples = database.Set<PointSample>();
        List<SampleRow> readings = await database.Set<Point>().AsNoTracking().Where(point => pointIds.Contains(point.Id))
            .Select(point => new SampleRow(point.Id, point.Enabled, samples.Where(item => item.PointId == point.Id)
                .OrderByDescending(item => item.SampledAt).FirstOrDefault())).ToListAsync(token);

        IReadOnlyDictionary<Guid, string> bits = await decoding.UndefinedCombinationsAsync(
            [.. readings.Where(item => item.Enabled && item.Sample?.Quality == PointDecoder.Indeterminate)
                .Select(item => item.PointId)], token);

        ArmingState[] arming = [.. (await pointArming.ReadAsync(equipmentIds, token)).Where(item => pointIds.Contains(item.PointId))];
        return OperationResult.Completed(new
        {
            screen,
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
        });
    }

    [GeneratedRegex("^page:([a-z0-9][a-z0-9-]{0,31}):([0-9a-fA-F-]{36})$", RegexOptions.CultureInvariant)]
    private static partial Regex PageScreen();
}
