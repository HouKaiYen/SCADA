namespace Scada.Server.Modules;

internal readonly record struct OperationResult(OperationStatus Status, object? Data = null)
{
    public static OperationResult Completed(object data) => new(OperationStatus.Completed, data);
    public static OperationResult Created(object data) => new(OperationStatus.Created, data);
    public static OperationResult Invalid => new(OperationStatus.Invalid);
    public static OperationResult Rejected(object errors) => new(OperationStatus.Invalid, errors);
    public static OperationResult Missing => new(OperationStatus.Missing);
    public static OperationResult Conflict => new(OperationStatus.Conflict);
    public static OperationResult Applied => new(OperationStatus.Applied);
}

internal enum OperationStatus
{
    Completed,
    Created,
    Invalid,
    Missing,
    Conflict,
    Applied
}
