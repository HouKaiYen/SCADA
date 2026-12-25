using Microsoft.AspNetCore.Identity;

namespace Scada.Server.Modules.Accounts;

internal sealed class AccountService(IAccountStore store)
{
    internal const string DefaultAdmin = "admin";
    private static readonly PasswordHasher<string> Hasher = new();

    internal enum SaveResult { Saved, Invalid, Unauthorized, Conflict }

    internal sealed record Login(string Username, string Role, bool MustChange);

    internal static string HashInitialPassword() => Hasher.HashPassword(DefaultAdmin, "admin");

    public async Task<Login?> AuthenticateAsync(
        string? username, string? password, CancellationToken cancellationToken)
    {
        if (!ValidUsername(username) || password is null or { Length: > 128 })
        {
            return null;
        }

        string name = username!.ToLowerInvariant();
        StoredAccount? account = await store.FindAsync(name, cancellationToken);
        return account is not null && Matches(name, account.Hash, password)
            ? new Login(name, account.Role, account.MustChange)
            : null;
    }

    public async Task<SaveResult> ChangeInitialPasswordAsync(
        string? currentPassword, string? newPassword, CancellationToken cancellationToken)
    {
        if (currentPassword is null or { Length: > 128 } || !ValidPassword(newPassword))
        {
            return SaveResult.Invalid;
        }

        StoredAccount? account = await store.FindAsync(DefaultAdmin, cancellationToken);
        if (account is not { MustChange: true } || !Matches(DefaultAdmin, account.Hash, currentPassword))
        {
            return SaveResult.Unauthorized;
        }

        string hash = Hasher.HashPassword(DefaultAdmin, newPassword!);
        return await store.UpdateInitialPasswordAsync(hash, account.Hash, cancellationToken)
            ? SaveResult.Saved : SaveResult.Conflict;
    }

    public Task<IReadOnlyList<AccountSummary>> ListAccountsAsync(CancellationToken cancellationToken) =>
        store.ListAsync(cancellationToken);

    public async Task<SaveResult> CreateAccountAsync(
        string? username, string? password, string? role, CancellationToken cancellationToken)
    {
        if (!ValidUsername(username) || !ValidPassword(password) || role is not { Length: > 0 and <= 64 }
            || !await store.RoleExistsAsync(role, cancellationToken))
        {
            return SaveResult.Invalid;
        }

        string name = username!.ToLowerInvariant();
        string hash = Hasher.HashPassword(name, password!);
        return await store.InsertAsync(name, hash, role, cancellationToken)
            ? SaveResult.Saved : SaveResult.Conflict;
    }

    private static bool ValidUsername(string? username) =>
        username is { Length: >= 1 and <= 64 }
        && username.All(character => char.IsAsciiLetterOrDigit(character) || character is '-' or '_');

    private static bool ValidPassword(string? password) =>
        password is { Length: >= 12 and <= 128 } && !string.IsNullOrWhiteSpace(password);

    private static bool Matches(string username, string hash, string password) =>
        Hasher.VerifyHashedPassword(username, hash, password) != PasswordVerificationResult.Failed;
}
