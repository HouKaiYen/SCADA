using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Accounts.Roles;

/// <summary>一個角色的全部授權，供角色頁與能力查詢回傳。</summary>
internal sealed record RoleGrants(
    IReadOnlyList<RoleGrants.Subsystem> Subsystems, IReadOnlyList<RoleGrants.Device> Devices, IReadOnlyList<string> Switches)
{
    internal sealed record Subsystem(string Id, IReadOnlyList<string> Actions);
    internal sealed record Device(Guid EquipmentId, IReadOnlyList<string> Actions);

    public static readonly RoleGrants Empty = new([], [], []);
}

internal static class RoleGrantReader
{
    public static async Task<RoleGrants> LoadAsync(ScadaDbContext database, string roleId, CancellationToken token)
    {
        List<RoleSubsystemGrant> subsystems = await database.Set<RoleSubsystemGrant>().AsNoTracking()
            .Where(item => item.RoleId == roleId).OrderBy(item => item.SubsystemId).ThenBy(item => item.Action).ToListAsync(token);
        List<RoleEquipmentException> exceptions = await database.Set<RoleEquipmentException>().AsNoTracking()
            .Where(item => item.RoleId == roleId).OrderBy(item => item.EquipmentId).ToListAsync(token);
        List<RoleEquipmentExceptionAction> actions = await database.Set<RoleEquipmentExceptionAction>().AsNoTracking()
            .Where(item => item.RoleId == roleId).OrderBy(item => item.Action).ToListAsync(token);
        List<string> switches = await database.Set<RoleSwitch>().AsNoTracking()
            .Where(item => item.RoleId == roleId).OrderBy(item => item.Switch).Select(item => item.Switch).ToListAsync(token);

        return new RoleGrants(
            [.. subsystems.GroupBy(item => item.SubsystemId)
                .Select(group => new RoleGrants.Subsystem(group.Key, [.. group.Select(item => item.Action)]))],
            [.. exceptions.Select(item => new RoleGrants.Device(item.EquipmentId,
                [.. actions.Where(action => action.EquipmentId == item.EquipmentId).Select(action => action.Action)]))],
            switches);
    }
}
