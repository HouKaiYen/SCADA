using Scada.Server.Deployment;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Site;
using Scada.Server.Modules.Site.PublicViewing;

namespace Scada.Server.Modules.Accounts.Roles;

/// <summary>
/// 依角色目前的授權判斷可做什麼。工程人員不受限；其他角色依「子系統授權＋設備例外」即時展開，
/// 因此子系統之後新增的設備與頁面自動沿用授權。免登入查看的訪客只能查看開放的子系統，由這裡集中判斷。
/// </summary>
internal sealed class RoleAccess(ScadaDbContext database)
{
    private const int GuidLength = 36;

    /// <summary>手動控制：點位所屬設備須有對應的控制動作；不屬於任何設備的點位只有工程人員能控制。</summary>
    public async Task<bool> CanControlPointAsync(string username, Guid pointId, string? action, CancellationToken token)
    {
        string? role = await RoleOfAsync(username, token);
        if (role == AccountsModule.Engineer)
        {
            return true;
        }
        if (role is null || action is null)
        {
            return false;
        }
        Guid? equipment = await EquipmentOfPointAsync(pointId, token);
        return equipment is { } id && await RoleCanOnEquipmentAsync(role, id, action, token);
    }

    public async Task<bool> CanOnEquipmentAsync(string username, Guid equipmentId, string action, CancellationToken token)
    {
        string? role = await RoleOfAsync(username, token);
        return role is not null && (role == AccountsModule.Engineer || await RoleCanOnEquipmentAsync(role, equipmentId, action, token));
    }

    /// <summary>能否讀取點位資料：依點位所屬設備的子系統查看權；不屬於任何設備的點位只有工程人員可讀。</summary>
    public Task<bool> CanViewPointAsync(ClaimsPrincipal principal, Guid pointId, CancellationToken token) =>
        CanControlPointAsync(principal.Identity!.Name!, pointId, RoleActions.View, token);

    public Task<Guid?> EquipmentOfPointAsync(Guid pointId, CancellationToken token) =>
        database.Set<EquipmentPoint>().Where(point => point.PointId == pointId)
            .Select(point => (Guid?)point.EquipmentId).SingleOrDefaultAsync(token);

    /// <summary>全案場開關（開關連動、開關需量卸載連動）。</summary>
    public async Task<bool> CanSwitchAsync(ClaimsPrincipal principal, string switchName, CancellationToken token)
    {
        string? role = await CurrentRoleAsync(principal, token);
        return role == AccountsModule.Engineer
            || (role is not null && await database.Set<RoleSwitch>().AnyAsync(item => item.RoleId == role && item.Switch == switchName, token));
    }

    /// <summary>子系統層級的動作（例如查看）。</summary>
    public async Task<bool> CanOnSubsystemAsync(ClaimsPrincipal principal, string subsystemId, string action, CancellationToken token)
    {
        if (VisitorPrincipal.Is(principal))
        {
            return action == RoleActions.View && (await VisitorSubsystemsAsync(principal, token)).Contains(subsystemId);
        }
        string? role = await CurrentRoleAsync(principal, token);
        return role == AccountsModule.Engineer
            || (role is not null && await HasSubsystemActionAsync(role, subsystemId, RoleActions.View, token)
                && await HasSubsystemActionAsync(role, subsystemId, action, token));
    }

    public async Task<object> CapabilitiesAsync(ClaimsPrincipal principal, CancellationToken token)
    {
        string? role = await CurrentRoleAsync(principal, token);
        bool full = role == AccountsModule.Engineer;
        RoleGrants grants = role is null || full ? RoleGrants.Empty : await RoleGrantReader.LoadAsync(database, role, token);
        return new { roleId = role, manageRoles = full, fullAccess = full, grants.Subsystems, grants.Devices, grants.Switches };
    }

    public async Task<bool> CanViewPageAsync(ClaimsPrincipal principal, string slug, CancellationToken token)
    {
        if (VisitorPrincipal.Is(principal))
        {
            return TrySplitSlug(slug, out string open, out Guid linked)
                && (await VisitorSubsystemsAsync(principal, token)).Contains(open)
                && await database.Set<SiteSubsystemPage>().AnyAsync(link => link.SubsystemId == open && link.PageId == linked, token);
        }
        string? role = await CurrentRoleAsync(principal, token);
        if (role is null)
        {
            return false;
        }
        if (role == AccountsModule.Engineer)
        {
            return true;
        }
        // 子系統頁面的圖控 slug 為「{子系統代碼}-{頁面識別碼}」；其他 slug 不屬於任何子系統
        if (!TrySplitSlug(slug, out string? subsystem, out Guid page))
        {
            return false;
        }
        return await HasSubsystemActionAsync(role, subsystem, RoleActions.View, token)
            && await database.Set<SiteSubsystemPage>().AnyAsync(link => link.SubsystemId == subsystem && link.PageId == page, token);
    }

    /// <summary>
    /// 免登入查看：這個來源目前可查看的子系統（已啟用且開放）。直接連入須屬於內部網段，經對外入口須另外開放。
    /// 空陣列代表仍要登入。
    /// </summary>
    public async Task<string[]> PublicSubsystemsAsync(RequestSource? source, CancellationToken token)
    {
        bool allowed = source is not null && (source.External
            ? await database.Set<SiteConfiguration>().AsNoTracking().AnyAsync(item => item.PublicViewExternal, token)
            : new InternalNetworks(await database.Set<SiteInternalNetwork>().AsNoTracking().ToListAsync(token)).Contains(source.Address));
        if (!allowed)
        {
            return [];
        }
        return await database.Set<SiteSubsystem>().AsNoTracking().Where(item => item.Enabled && item.PublicView)
            .OrderBy(item => item.SortOrder).ThenBy(item => item.Id).Select(item => item.Id).ToArrayAsync(token);
    }

    /// <summary>可查看的子系統；null 代表不受限（工程人員）。</summary>
    public async Task<string[]?> VisibleSubsystemsAsync(ClaimsPrincipal principal, CancellationToken token)
    {
        if (VisitorPrincipal.Is(principal))
        {
            return await VisitorSubsystemsAsync(principal, token);
        }
        string? role = await CurrentRoleAsync(principal, token);
        if (role is null)
        {
            return [];
        }
        return role == AccountsModule.Engineer
            ? null
            : await database.Set<RoleSubsystemGrant>()
                .Where(grant => grant.RoleId == role && grant.Action == RoleActions.View).Select(grant => grant.SubsystemId)
                .ToArrayAsync(token);
    }

    /// <summary>可查看的圖控頁；null 代表不受限（工程人員）。</summary>
    public async Task<string[]?> VisiblePagesAsync(ClaimsPrincipal principal, CancellationToken token)
    {
        string[]? subsystems = await VisibleSubsystemsAsync(principal, token);
        if (subsystems is null)
        {
            return null;
        }
        List<SiteSubsystemPage> links = await database.Set<SiteSubsystemPage>().AsNoTracking()
            .Where(link => subsystems.Contains(link.SubsystemId)).ToListAsync(token);
        return [.. links.Select(link => Slug(link.SubsystemId, link.PageId))];
    }

    /// <summary>能否查看設備：有帳號者依角色查看權，訪客依開放的子系統。</summary>
    public async Task<bool> CanViewEquipmentAsync(ClaimsPrincipal principal, Guid equipmentId, CancellationToken token)
    {
        if (!VisitorPrincipal.Is(principal))
        {
            return await CanOnEquipmentAsync(principal.Identity!.Name!, equipmentId, RoleActions.View, token);
        }
        string[] open = await VisitorSubsystemsAsync(principal, token);
        return await database.Set<EquipmentItem>().AnyAsync(item => item.Id == equipmentId && open.Contains(item.SubsystemId), token);
    }

    /// <summary>屬於這些子系統設備的點位。</summary>
    public async Task<HashSet<Guid>> PointsInAsync(IReadOnlyCollection<Guid> points, string[] subsystems, CancellationToken token) =>
        [.. await (
            from point in database.Set<EquipmentPoint>().AsNoTracking()
            join equipment in database.Set<EquipmentItem>() on point.EquipmentId equals equipment.Id
            where points.Contains(point.PointId) && subsystems.Contains(equipment.SubsystemId)
            select point.PointId).ToArrayAsync(token)];

    private Task<string[]> VisitorSubsystemsAsync(ClaimsPrincipal visitor, CancellationToken token) =>
        PublicSubsystemsAsync(VisitorPrincipal.SourceOf(visitor), token);

    internal static string Slug(string subsystemId, Guid pageId) => $"{subsystemId}-{pageId:D}";

    private static bool TrySplitSlug(string slug, out string subsystem, out Guid page)
    {
        subsystem = "";
        page = Guid.Empty;
        if (slug.Length <= GuidLength + 1 || slug[^(GuidLength + 1)] != '-'
            || !Guid.TryParseExact(slug[^GuidLength..], "D", out page))
        {
            return false;
        }
        subsystem = slug[..^(GuidLength + 1)];
        return true;
    }

    private async Task<bool> RoleCanOnEquipmentAsync(string role, Guid equipmentId, string action, CancellationToken token)
    {
        string? subsystem = await database.Set<EquipmentItem>().Where(item => item.Id == equipmentId)
            .Select(item => item.SubsystemId).SingleOrDefaultAsync(token);
        if (subsystem is null || !await HasSubsystemActionAsync(role, subsystem, RoleActions.View, token))
        {
            return false;
        }
        if (action == RoleActions.View)
        {
            return true;
        }
        return await database.Set<RoleEquipmentException>().AnyAsync(item => item.RoleId == role && item.EquipmentId == equipmentId, token)
            ? await database.Set<RoleEquipmentExceptionAction>().AnyAsync(item => item.RoleId == role
                && item.EquipmentId == equipmentId && item.Action == action, token)
            : await HasSubsystemActionAsync(role, subsystem, action, token);
    }

    private Task<bool> HasSubsystemActionAsync(string role, string subsystem, string action, CancellationToken token) =>
        database.Set<RoleSubsystemGrant>().AnyAsync(grant => grant.RoleId == role && grant.SubsystemId == subsystem
            && grant.Action == action, token);

    private Task<string?> RoleOfAsync(string username, CancellationToken token) =>
        database.Accounts.Where(account => account.Username == username)
            .Select(account => (string?)account.Role).SingleOrDefaultAsync(token);

    private Task<string?> CurrentRoleAsync(ClaimsPrincipal principal, CancellationToken token)
    {
        bool initial = principal.HasClaim(AccountsModule.InitialPasswordSession, "true");
        return database.Accounts.Where(account => account.Username == principal.Identity!.Name
                && (!initial || account.PasswordChangeRequired))
            .Select(account => (string?)account.Role).SingleOrDefaultAsync(token);
    }
}
