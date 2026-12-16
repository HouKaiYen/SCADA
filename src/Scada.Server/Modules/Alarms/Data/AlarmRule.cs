namespace Scada.Server.Modules.Alarms;

internal sealed record AlarmRule(Guid Id, string Name, string Category, int Priority, string? PagePath);
