namespace Scada.Server.Modules.Reliability;

/// <summary>一台設備某一版的判斷點位；點位移除時由資料庫清空該欄。</summary>
internal sealed record ReliabilityBinding(Guid EquipmentId, DateTime EffectiveAt, Guid? OperatingPointId,
    double OperatingValue, Guid? FaultPointId, double FaultValue, int ValidForSeconds)
{
    /// <summary>任一點位已移除；重新選擇前不累計時數。</summary>
    public bool NeedsReselection => OperatingPointId is null || FaultPointId is null;
}
