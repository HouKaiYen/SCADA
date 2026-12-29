namespace Scada.Server.Modules.Accounts;

internal interface IAccountStore
{
    Task<StoredAccount?> FindAsync(string username, CancellationToken cancellationToken);
    Task<bool> RoleExistsAsync(string role, CancellationToken cancellationToken);

    /// <summary>目前雜湊仍是 <paramref name="oldHash"/> 時換成新雜湊並解除須換密碼標記。</summary>
    Task<bool> ChangePasswordAsync(string username, string newHash, string oldHash, CancellationToken cancellationToken);

    /// <summary>寫入重設的雜湊並標記須換密碼；帳號不存在時回傳 false。</summary>
    Task<bool> ResetPasswordAsync(string username, string newHash, CancellationToken cancellationToken);

    Task<IReadOnlyList<AccountSummary>> ListAsync(CancellationToken cancellationToken);

    Task<bool> InsertAsync(string username, string hash, string role, CancellationToken cancellationToken);
}

internal sealed record StoredAccount(string Hash, string Role, bool MustChange);

internal sealed record AccountSummary(string Username, string RoleId, bool MustChange);
