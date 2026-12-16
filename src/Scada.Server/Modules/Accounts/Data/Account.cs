namespace Scada.Server.Modules.Accounts;

internal sealed class Account
{
    public required string Username { get; init; }
    public required string PasswordHash { get; init; }
    public required string Role { get; init; }
    public bool PasswordChangeRequired { get; init; }
}
