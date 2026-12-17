using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Equipment;

/// <summary>設備點位與通訊位址啟用狀態的共用資料操作；呼叫端負責交易。</summary>
internal sealed class EquipmentPointStore(ScadaDbContext database)
{
    /// <summary>刪除設備點位（計算點位、解碼、歷史），並把不再被引用的位址改回不啟用。</summary>
    public async Task RemovePointsAsync(Guid[] pointIds, CancellationToken token)
    {
        if (pointIds.Length == 0)
        {
            return;
        }

        Guid[] sources = await SourcesOfAsync(pointIds, token);
        await database.Set<PointSample>().Where(sample => pointIds.Contains(sample.PointId)).ExecuteDeleteAsync(token);
        await database.Set<Point>().Where(point => pointIds.Contains(point.Id) && point.IsCalculated)
            .ExecuteDeleteAsync(token);
        await ReleaseAddressesAsync(sources, token);
    }

    /// <summary>點位解碼引用的所有位址（數值來源、小數位與放大倍率來源）。</summary>
    public async Task<Guid[]> SourcesOfAsync(Guid[] pointIds, CancellationToken token) =>
        [.. await database.Set<PointDecodingConfiguration>().AsNoTracking()
            .Where(configuration => pointIds.Contains(configuration.PointId))
            .SelectMany(configuration => configuration.Sources.Select(source => source.SourcePointId))
            .Distinct().ToListAsync(token)];

    /// <summary>啟用被設備點位引用的位址。</summary>
    public Task EnableAddressesAsync(Guid[] addressIds, CancellationToken token) =>
        database.Set<Point>().Where(point => addressIds.Contains(point.Id) && !point.IsCalculated && !point.Enabled)
            .ExecuteUpdateAsync(update => update.SetProperty(point => point.Enabled, true), token);

    /// <summary>候選位址中已沒有任何解碼引用者改回不啟用。</summary>
    public Task ReleaseAddressesAsync(Guid[] candidates, CancellationToken token)
    {
        IQueryable<PointDecodingConfiguration> configurations = database.Set<PointDecodingConfiguration>();
        return database.Set<Point>()
            .Where(point => candidates.Contains(point.Id) && !point.IsCalculated && point.Enabled
                && !configurations.Any(configuration =>
                    configuration.Sources.Any(source => source.SourcePointId == point.Id)))
            .ExecuteUpdateAsync(update => update.SetProperty(point => point.Enabled, false), token);
    }
}
