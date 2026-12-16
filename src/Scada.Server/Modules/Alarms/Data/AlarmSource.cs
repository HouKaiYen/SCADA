namespace Scada.Server.Modules.Alarms;

internal sealed record AlarmSource(Guid RuleId, Guid PointId, double ActiveValue);
