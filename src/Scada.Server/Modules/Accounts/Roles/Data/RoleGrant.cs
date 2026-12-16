namespace Scada.Server.Modules.Accounts.Roles;

internal sealed record RoleGrant(string RoleId, string ResourceType, string ResourceId, string Action);
