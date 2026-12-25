namespace Scada.Server.Modules.Accounts.Roles;

internal sealed class AccessRole
{
    public required string Id { get; init; }
    public required string Name { get; set; }
    public bool IsBuiltIn { get; init; }
}
