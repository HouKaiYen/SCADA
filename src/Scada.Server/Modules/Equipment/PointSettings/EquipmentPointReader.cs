using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment.AlarmSettings;
using Scada.Server.Modules.Equipment.Placements;

namespace Scada.Server.Modules.Equipment.PointSettings;

/// <summary>讀取設備的點位內容：工程編輯、設備清單與監控畫面。</summary>
internal sealed class EquipmentPointReader(ScadaDbContext database, EquipmentContentReader contents,
    EquipmentPlacementService placements)
{
    public async Task<OperationResult> GetAsync(Guid equipmentId, CancellationToken token)
    {
        EquipmentItem? item = await database.Set<EquipmentItem>().AsNoTracking()
            .SingleOrDefaultAsync(entry => entry.Id == equipmentId, token);
        return item is null ? OperationResult.Missing : OperationResult.Completed(await ViewAsync(item, token));
    }

    /// <summary>設備目前的全部內容，結構與發布相同；供修改其中一部分後整批發布。沒有這台設備時為 null。</summary>
    internal async Task<PublishInput?> ReadForEditAsync(Guid equipmentId, CancellationToken token)
    {
        var item = await database.Set<EquipmentItem>().AsNoTracking().Where(entry => entry.Id == equipmentId)
            .Select(entry => new { entry.Revision, entry.RunPointId }).SingleOrDefaultAsync(token);
        if (item is null)
        {
            return null;
        }
        EquipmentContent content = await contents.ReadAsync(equipmentId, token);
        return new PublishInput(item.Revision, item.RunPointId, content.CardRows, [.. content.Points], content.Lighting);
    }

    /// <summary>全部設備的點位內容；工程畫面一次讀完，不必每台設備各發一次請求。</summary>
    public async Task<OperationResult> ListAsync(CancellationToken token) => OperationResult.Completed(
        await ViewsAsync(await database.Set<EquipmentItem>().AsNoTracking().OrderBy(item => item.Id).ToListAsync(token), token));

    public async Task<object> ViewAsync(EquipmentItem item, CancellationToken token) =>
        (await ViewsAsync([await database.Set<EquipmentItem>().AsNoTracking().SingleAsync(entry => entry.Id == item.Id, token)],
            token))[0];

    private async Task<object[]> ViewsAsync(List<EquipmentItem> items, CancellationToken token)
    {
        IReadOnlyDictionary<Guid, EquipmentContent> all = await contents.ReadAsync([.. items.Select(item => item.Id)], token);
        ILookup<Guid, PagePlacement> placed = await placements.OfPointsAsync(
            [.. all.Values.SelectMany(content => content.Points).Select(point => point.Id!.Value)], token);
        return [.. items.Select(item => new
        {
            equipmentId = item.Id,
            revision = item.Revision,
            runPointId = item.RunPointId,
            cardRows = all[item.Id].CardRows,
            lighting = all[item.Id].Lighting,
            points = all[item.Id].Points.Select(point => point with { Placements = [.. placed[point.Id!.Value]] })
        })];
    }

    /// <summary>
    /// 監控畫面使用的設備內容：與設定畫面相同的點位與解碼設定，但不含通訊位址與位址來源，操作員不需要也不該看到。
    /// </summary>
    /// <param name="items">設備與要帶的點位；點位為 null 時帶全部，有值時只帶這些（單獨放到其他頁面的點位）。</param>
    internal async Task<object[]> MonitoringViewsAsync(IReadOnlyList<(EquipmentItem Item, Guid[]? Only)> items,
        CancellationToken token)
    {
        Guid[] ids = [.. items.Select(entry => entry.Item.Id)];
        IReadOnlyDictionary<Guid, EquipmentContent> all = await contents.ReadAsync(ids, token);
        Dictionary<Guid, AlarmCameras> cameras = await AlarmCameraStore.ReadAsync(database, ids, token);
        return [.. items.Select(entry =>
        {
            (EquipmentItem item, Guid[]? only) = entry;
            EquipmentContent content = all[item.Id];
            return new
            {
                id = item.Id,
                name = item.Name,
                subsystemId = item.SubsystemId,
                pageId = item.PageId,
                icon = item.Icon,
                showBesidePlan = item.ShowBesidePlan,
                alarmTarget = item.AlarmTarget,
                alarmCameras = cameras.GetValueOrDefault(item.Id),
                runPointId = item.RunPointId,
                cardRows = only is null ? content.CardRows
                    : [.. content.CardRows.Select(row => row.Where(only.Contains).ToArray()).Where(row => row.Length > 0)],
                lighting = content.Lighting,
                points = content.Points.Where(point => only is null || only.Contains(point.Id!.Value)).Select(WithoutAddresses)
            };
        })];
    }

    /// <summary>監控畫面不帶通訊位址；多位元組合改帶位元數，供畫面把組合代碼換成組合位元。</summary>
    private static PointInput WithoutAddresses(PointInput point) => point with
    {
        AddressId = null,
        Decode = point.Decode! with
        {
            BitCount = point.Decode.Mode == "bitCombo" ? point.Decode.AdditionalAddressIds!.Length + 1 : point.Decode.BitCount,
            DecimalPlacesSourceId = null,
            MultiplierSourceId = null,
            AdditionalAddressIds = null
        }
    };
}
