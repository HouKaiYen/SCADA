namespace Scada.Server.Modules.Points;

internal sealed record Point(Guid Id, Guid DeviceId, string Name, bool Enabled, bool IsCalculated, string? Note = null);
