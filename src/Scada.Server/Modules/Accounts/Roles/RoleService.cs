using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Accounts.Roles;

internal sealed class RoleService(ScadaDbContext database)
{
    internal sealed record SubsystemInput(string? Id, string[]? Actions);
    internal sealed record DeviceInput(Guid? EquipmentId, string[]? Actions);
    internal sealed record RoleInput(string? Name, SubsystemInput?[]? Subsystems, DeviceInput?[]? Devices, string[]? Switches);

    public async Task<OperationResult> ListAsync(CancellationToken token)
    {
        List<AccessRole> roles = await database.Set<AccessRole>().AsNoTracking().OrderBy(role => role.Id).ToListAsync(token);
        List<object> result = [];
        foreach (AccessRole role in roles)
        {
            bool full = role.Id == AccountsModule.Engineer;
            RoleGrants grants = full ? RoleGrants.Empty : await RoleGrantReader.LoadAsync(database, role.Id, token);
            result.Add(new { role.Id, role.Name, role.IsBuiltIn, fullAccess = full, grants.Subsystems, grants.Devices, grants.Switches });
        }
        return OperationResult.Completed(result);
    }

    public async Task<OperationResult> SaveAsync(string id, RoleInput input, CancellationToken token)
    {
        string? name = input.Name?.Trim();
        if (!ValidId(id) || name is not { Length: > 0 and <= 160 } || !ValidGrants(input))
        {
            return OperationResult.Invalid;
        }
        if (id == AccountsModule.Engineer)
        {
            return OperationResult.Conflict;
        }
        Guid[] equipment = [.. input.Devices!.Select(device => device!.EquipmentId!.Value)];
        if (await database.Set<EquipmentItem>().CountAsync(item => equipment.Contains(item.Id), token) != equipment.Length)
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        await database.Database.ExecuteSqlRawAsync("LOCK TABLE scada_roles IN SHARE ROW EXCLUSIVE MODE", token);
        if ((await database.Set<AccessRole>().Where(role => role.Id != id).Select(role => role.Name).ToListAsync(token))
            .Any(other => other.Equals(name, StringComparison.OrdinalIgnoreCase)))
        {
            return OperationResult.Conflict;
        }
        AccessRole? role = await database.Set<AccessRole>().FindAsync([id], token);
        if (role is null)
        {
            database.Add(new AccessRole { Id = id, Name = name });
        }
        else
        {
            role.Name = name;
        }

        await database.Set<RoleSubsystemGrant>().Where(grant => grant.RoleId == id).ExecuteDeleteAsync(token);
        await database.Set<RoleEquipmentException>().Where(exception => exception.RoleId == id).ExecuteDeleteAsync(token);
        await database.Set<RoleSwitch>().Where(item => item.RoleId == id).ExecuteDeleteAsync(token);
        database.AddRange(input.Subsystems!.SelectMany(subsystem => subsystem!.Actions!.Select(action =>
            new RoleSubsystemGrant(id, subsystem.Id!, action))));
        database.AddRange(input.Devices!.Select(device => new RoleEquipmentException(id, device!.EquipmentId!.Value)));
        await database.SaveChangesAsync(token);
        database.AddRange(input.Devices!.SelectMany(device => device!.Actions!.Select(action =>
            new RoleEquipmentExceptionAction(id, device.EquipmentId!.Value, action))));
        database.AddRange(input.Switches!.Select(item => new RoleSwitch(id, item)));
        await database.SaveChangesAsync(token);
        await transaction.CommitAsync(token);
        return OperationResult.Completed(new { id, name });
    }

    /// <summary>刪除自訂角色；內建角色與仍有帳號使用的角色不可刪除，授權隨角色一併移除。</summary>
    public async Task<OperationResult> DeleteAsync(string id, CancellationToken token)
    {
        if (!ValidId(id))
        {
            return OperationResult.Invalid;
        }
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        await database.Database.ExecuteSqlRawAsync("LOCK TABLE scada_accounts IN SHARE ROW EXCLUSIVE MODE", token);
        AccessRole? role = await database.Set<AccessRole>().FindAsync([id], token);
        if (role is null)
        {
            return OperationResult.Missing;
        }
        if (role.IsBuiltIn || await database.Accounts.AnyAsync(account => account.Role == id, token))
        {
            return OperationResult.Conflict;
        }
        database.Remove(role);
        await database.SaveChangesAsync(token);
        await transaction.CommitAsync(token);
        return OperationResult.Completed(new { id });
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
        if (current == AccountsModule.Engineer && roleId != current
            && !await database.Accounts.AnyAsync(item => item.Role == current && item.Username != username, token))
        {
            return OperationResult.Conflict;
        }
        await account.ExecuteUpdateAsync(update => update.SetProperty(item => item.Role, roleId), token);
        await transaction.CommitAsync(token);
        return OperationResult.Completed(new { username, roleId });
    }

    private static bool ValidGrants(RoleInput input)
    {
        if (input.Subsystems is not { Length: <= 100 } subsystems || input.Devices is not { Length: <= 2000 } devices
            || input.Switches is not { } switches)
        {
            return false;
        }
        return subsystems.All(item => item is { Id: { } id, Actions: { } actions } && SiteConfigurationService.SubsystemIds.Contains(id)
                && actions.All(RoleActions.Subsystem.Contains) && actions.Distinct().Count() == actions.Length
                && RoleActions.SubsystemConsistent(actions))
            && subsystems.Select(item => item!.Id).Distinct().Count() == subsystems.Length
            && devices.All(item => item is { EquipmentId: { } equipment, Actions: { } actions } && equipment != Guid.Empty
                && actions.All(RoleActions.Device.Contains) && actions.Distinct().Count() == actions.Length
                && RoleActions.ScheduleConsistent(actions))
            && devices.Select(item => item!.EquipmentId).Distinct().Count() == devices.Length
            && switches.All(RoleActions.Switches.Contains) && switches.Distinct().Count() == switches.Length;
    }

    private static bool ValidId(string id) => id is { Length: > 0 and <= 64 }
        && id.All(character => character is >= 'a' and <= 'z' or >= '0' and <= '9' or '-');
}
