namespace Scada.Server.Modules.Equipment;

/// <summary>點位總表上放了哪些設備與點位（由圖控模組實作）。</summary>
internal interface IPointBoardContents
{
    Task<bool> ShowsAnyAsync(string subsystemId, Guid pageId, Guid equipmentId, Guid[] pointIds, CancellationToken token);
}
