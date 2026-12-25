namespace Scada.Server.Modules.Accounts;

internal interface IAccountStore
{
    Task<StoredAccount?> FindAsync(string username, CancellationToken cancellationToken);
    Task<bool> RoleExistsAsync(string role, CancellationToken cancellationToken);

    Task<bool> UpdateInitialPasswordAsync(string newHash, string oldHash, CancellationToken cancellationToken);

    Task<IReadOnlyList<AccountSummary>> ListAsync(CancellationToken cancellationToken);

    Task<bool> InsertAsync(string username, string hash, string role, CancellationToken cancellationToken);
}

internal sealed record StoredAccount(string Hash, string Role, bool MustChange);

internal sealed record AccountSummary(string Username, string RoleId, bool MustChange);
