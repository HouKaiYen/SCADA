namespace Scada.Server.Modules.Points;

internal sealed record PointBindingChange(Guid Id, Guid PointId, string PreviousAddress, string Address,
    string Actor, DateTimeOffset ChangedAt);
