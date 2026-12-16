namespace Scada.Server.Modules.Points;

internal sealed record Device(Guid Id, string CategoryCode, string Name, string? Protocol);
