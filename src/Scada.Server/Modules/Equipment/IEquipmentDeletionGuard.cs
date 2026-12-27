namespace Scada.Server.Modules.Equipment;

/// <summary>其他模組仍在使用設備時擋下刪除。</summary>
internal interface IEquipmentDeletionGuard
{
    /// <summary>在已鎖定設備列的刪除交易內呼叫；回傳拒絕結果，可以刪除時為 null。</summary>
    Task<OperationResult?> CheckAsync(Guid equipmentId, CancellationToken token);
}
