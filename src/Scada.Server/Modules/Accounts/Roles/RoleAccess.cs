using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Accounts.Roles;

internal sealed class RoleAccess(ScadaDbContext database)
{
    private const string GraphicPage = "graphic-page";
    private const string View = "view";

    public Task<bool> CanControlAsync(string username, Guid deviceId, string? action, bool administratorAllowed,
        CancellationToken token)
    {
        string resource = deviceId.ToString();
        return database.Accounts.AnyAsync(account => account.Username == username &&
            (account.Role == AccountsModule.Administrator ? administratorAllowed : action != null
                && database.Set<RoleGrant>().Any(grant => grant.RoleId == account.Role
                    && grant.ResourceType == "manual-control" && grant.ResourceId == resource && grant.Action == action)), token);
    }

    public async Task<object> CapabilitiesAsync(ClaimsPrincipal principal, CancellationToken token)
    {
        string? role = await CurrentRoleAsync(principal, token);
        List<RoleGrant> grants = await database.Set<RoleGrant>().AsNoTracking()
            .Where(grant => grant.RoleId == role).OrderBy(grant => grant.ResourceType)
            .ThenBy(grant => grant.ResourceId).ThenBy(grant => grant.Action).ToListAsync(token);
        return new { roleId = role, manageRoles = role == AccountsModule.Administrator, grants };
    }

    public async Task<bool> CanViewPageAsync(ClaimsPrincipal principal, string slug, CancellationToken token)
    {
        string? role = await CurrentRoleAsync(principal, token);
        return role == AccountsModule.Administrator || (role is not null
            && await ViewGrants(role).AnyAsync(grant => grant.ResourceId == slug, token));
    }

    // Null represents unrestricted access for the built-in administrator.
    public async Task<string[]?> VisiblePagesAsync(ClaimsPrincipal principal, CancellationToken token)
    {
        string? role = await CurrentRoleAsync(principal, token);
        return role switch
        {
            null => [],
            AccountsModule.Administrator => null,
            _ => await ViewGrants(role).Select(grant => grant.ResourceId).ToArrayAsync(token)
        };
    }

    private Task<string?> CurrentRoleAsync(ClaimsPrincipal principal, CancellationToken token)
    {
        bool initial = principal.HasClaim(AccountsModule.InitialPasswordSession, "true");
        return database.Accounts.Where(account => account.Username == principal.Identity!.Name
                && (!initial || account.PasswordChangeRequired))
            .Select(account => (string?)account.Role).SingleOrDefaultAsync(token);
    }

    private IQueryable<RoleGrant> ViewGrants(string role) => database.Set<RoleGrant>()
        .Where(grant => grant.RoleId == role && grant.ResourceType == GraphicPage && grant.Action == View);
}
