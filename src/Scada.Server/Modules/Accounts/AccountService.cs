using Microsoft.AspNetCore.Identity;

namespace Scada.Server.Modules.Accounts;

internal sealed class AccountService(IAccountStore store)
{
    internal const string DefaultAdmin = "admin";
    private static readonly PasswordHasher<string> Hasher = new();

    internal enum SaveResult { Saved, Invalid, Unauthorized, Conflict, Forbidden, NotFound }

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

    internal static bool IsInitialPassword(string username, string currentPassword) =>
        username == DefaultAdmin && currentPassword == DefaultAdmin;

    /// <summary>
    /// 帳號輸入目前密碼更換自己的密碼，成功後解除須換密碼標記。
    /// <paramref name="initialOnly"/>：未登入的主機本機請求只能更換初始管理員密碼。
    /// 仍是初始管理員密碼時只接受主機本機（<paramref name="local"/>）。
    /// </summary>
    public async Task<SaveResult> ChangePasswordAsync(string username, string? currentPassword, string? newPassword,
        bool local, bool initialOnly, CancellationToken cancellationToken)
    {
        if (currentPassword is null or { Length: > 128 } || !ValidPassword(newPassword))
        {
            return SaveResult.Invalid;
        }

        StoredAccount? account = await store.FindAsync(username, cancellationToken);
        bool initial = account is { MustChange: true } && IsInitialPassword(username, currentPassword);
        if (account is null || (initialOnly && !initial) || !Matches(username, account.Hash, currentPassword))
        {
            return SaveResult.Unauthorized;
        }

        if (initial && !local)
        {
            return SaveResult.Forbidden;
        }

        // 沿用目前密碼等於沒換：重設給的臨時密碼必須失效。
        if (newPassword == currentPassword)
        {
            return SaveResult.Invalid;
        }

        string hash = Hasher.HashPassword(username, newPassword!);
        return await store.ChangePasswordAsync(username, hash, account.Hash, cancellationToken)
            ? SaveResult.Saved : SaveResult.Conflict;
    }

    /// <summary>工程人員重設其他帳號的密碼，該帳號下次登入須自行更換。</summary>
    public async Task<SaveResult> ResetPasswordAsync(
        string username, string? actor, string? newPassword, CancellationToken cancellationToken)
    {
        if (!ValidUsername(username) || !ValidPassword(newPassword)
            || username.Equals(actor, StringComparison.OrdinalIgnoreCase))
        {
            return SaveResult.Invalid;
        }

        string name = username.ToLowerInvariant();
        string hash = Hasher.HashPassword(name, newPassword!);
        return await store.ResetPasswordAsync(name, hash, cancellationToken)
            ? SaveResult.Saved : SaveResult.NotFound;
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
