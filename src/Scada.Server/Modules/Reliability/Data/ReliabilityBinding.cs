namespace Scada.Server.Modules.Reliability;

internal sealed record ReliabilityBinding(Guid DeviceId, DateTime EffectiveAt, Guid OperatingPointId,
    double OperatingValue, Guid FaultPointId, double FaultValue, int ValidForSeconds);
