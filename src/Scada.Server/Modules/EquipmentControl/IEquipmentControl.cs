namespace Scada.Server.Modules.EquipmentControl;

internal interface IEquipmentControl
{
    Task<EquipmentControlAudit> ExecuteAsync(EquipmentControlRequest request, CancellationToken cancellationToken);
}

internal sealed record EquipmentControlRequest(Guid PointId, double Value, string Actor, EquipmentCommandSource Source,
    string? Role = null);
