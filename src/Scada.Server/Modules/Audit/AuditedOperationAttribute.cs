namespace Scada.Server.Modules.Audit;

[AttributeUsage(AttributeTargets.Method)]
internal sealed class AuditedOperationAttribute(string operation, string? target = null) : Attribute
{
    public string Operation { get; } = operation;
    public string? Target { get; } = target;
}
