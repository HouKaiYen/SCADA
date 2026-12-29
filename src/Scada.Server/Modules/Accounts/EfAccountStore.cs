using Scada.Server.Database;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Accounts;

internal sealed class EfAccountStore(ScadaDbContext database) : IAccountStore
{
    public Task<StoredAccount?> FindAsync(string username, CancellationToken cancellationToken) =>
        database.Accounts.AsNoTracking()
            .Where(account => account.Username == username)
            .Select(account => new StoredAccount(account.PasswordHash, account.Role, account.PasswordChangeRequired))
            .SingleOrDefaultAsync(cancellationToken);

    public async Task<IReadOnlyList<AccountSummary>> ListAsync(CancellationToken cancellationToken) =>
        await database.Accounts.AsNoTracking().OrderBy(account => account.Username)
            .Select(account => new AccountSummary(account.Username, account.Role, account.PasswordChangeRequired))
            .ToListAsync(cancellationToken);

    public Task<bool> RoleExistsAsync(string role, CancellationToken cancellationToken) =>
        database.Set<AccessRole>().AnyAsync(item => item.Id == role, cancellationToken);

    public async Task<bool> ChangePasswordAsync(
        string username, string newHash, string oldHash, CancellationToken cancellationToken)
    {
        int affected = await database.Accounts
            .Where(account => account.Username == username && account.PasswordHash == oldHash)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(account => account.PasswordHash, newHash)
                .SetProperty(account => account.PasswordChangeRequired, false), cancellationToken);

        return affected == 1;
    }

    public async Task<bool> ResetPasswordAsync(string username, string newHash, CancellationToken cancellationToken)
    {
        int affected = await database.Accounts.Where(account => account.Username == username)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(account => account.PasswordHash, newHash)
                .SetProperty(account => account.PasswordChangeRequired, true), cancellationToken);

        return affected == 1;
    }

    public async Task<bool> InsertAsync(string username, string hash, string role, CancellationToken cancellationToken)
    {
        Account account = new() { Username = username, PasswordHash = hash, Role = role };
        database.Accounts.Add(account);
        try
        {
            await database.SaveChangesAsync(cancellationToken);
            return true;
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "scada_accounts_pkey" })
        {
            database.Entry(account).State = EntityState.Detached;
            return false;
        }
    }
}
