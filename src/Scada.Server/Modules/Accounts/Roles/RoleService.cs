using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Accounts.Roles;

internal sealed class RoleService(ScadaDbContext database)
{
    internal sealed record GrantInput(string? ResourceType, string? ResourceId, string? Action);
    internal sealed record RoleInput(string? Name, GrantInput?[]? Grants);

    public async Task<OperationResult> ListAsync(CancellationToken token)
    {
        List<AccessRole> roles = await database.Set<AccessRole>().AsNoTracking().OrderBy(role => role.Id).ToListAsync(token);
        List<RoleGrant> grants = await database.Set<RoleGrant>().AsNoTracking()
            .OrderBy(grant => grant.ResourceType).ThenBy(grant => grant.ResourceId).ThenBy(grant => grant.Action).ToListAsync(token);
        ILookup<string, RoleGrant> byRole = grants.ToLookup(grant => grant.RoleId);
        return OperationResult.Completed(roles.Select(role => new { role.Id, role.Name, role.IsBuiltIn, grants = byRole[role.Id] }));
    }

    public async Task<OperationResult> SaveAsync(string id, RoleInput input, CancellationToken token)
    {
        string? name = input.Name?.Trim();
        if (!ValidId(id) || name is not { Length: > 0 and <= 160 } || input.Grants is not { Length: <= 500 }
            || input.Grants.Any(grant => !ValidGrant(grant)) || input.Grants.Distinct().Count() != input.Grants.Length)
        {
            return OperationResult.Invalid;
        }
        if (id == AccountsModule.Administrator)
        {
            return OperationResult.Conflict;
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        await database.Database.ExecuteSqlRawAsync("LOCK TABLE scada_roles IN SHARE ROW EXCLUSIVE MODE", token);
        AccessRole? role = await database.Set<AccessRole>().FindAsync([id], token);
        if (role is null)
        {
            database.Add(new AccessRole { Id = id, Name = name });
        }
        else
        {
            role.Name = name;
        }

        await database.Set<RoleGrant>().Where(grant => grant.RoleId == id).ExecuteDeleteAsync(token);
        database.AddRange(input.Grants.Select(grant => new RoleGrant(id, grant!.ResourceType!, grant.ResourceId!, grant.Action!)));
        await database.SaveChangesAsync(token);
        await transaction.CommitAsync(token);
        return OperationResult.Completed(new { id, name });
    }

    public async Task<OperationResult> AssignAsync(string username, string? roleId, CancellationToken token)
    {
        if (roleId is null || !ValidId(roleId))
        {
            return OperationResult.Invalid;
        }
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        await database.Database.ExecuteSqlRawAsync("LOCK TABLE scada_accounts IN SHARE ROW EXCLUSIVE MODE", token);
        if (!await database.Set<AccessRole>().AnyAsync(role => role.Id == roleId, token))
        {
            return OperationResult.Missing;
        }
        IQueryable<Account> account = database.Accounts.Where(item => item.Username == username);
        string? current = await account.Select(item => item.Role).SingleOrDefaultAsync(token);
        if (current is null)
        {
            return OperationResult.Missing;
        }
        if (current == AccountsModule.Administrator && roleId != current
            && !await database.Accounts.AnyAsync(item => item.Role == current && item.Username != username, token))
        {
            return OperationResult.Conflict;
        }
        await account.ExecuteUpdateAsync(update => update.SetProperty(item => item.Role, roleId), token);
        await transaction.CommitAsync(token);
        return OperationResult.Completed(new { username, roleId });
    }

    private static bool ValidId(string id) => id is { Length: > 0 and <= 64 }
        && id.All(character => character is >= 'a' and <= 'z' or >= '0' and <= '9' or '-');

    private static bool ValidGrant(GrantInput? grant) => grant is not null && grant.ResourceType switch
    {
        "graphic-page" => grant.Action == "view" && grant.ResourceId is string slug && ValidId(slug),
        "manual-control" or "schedule" => Guid.TryParseExact(grant.ResourceId, "D", out Guid deviceId)
            && grant.ResourceId == deviceId.ToString() && grant.Action is string action && ValidId(action),
        _ => false
    };
}
