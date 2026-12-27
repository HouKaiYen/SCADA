using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Equipment.Items;

internal sealed class EquipmentAccessScope(ScadaDbContext database) : IEquipmentScope
{
    public Task<Guid?> EquipmentOfPointAsync(Guid pointId, CancellationToken token) =>
        database.Set<EquipmentPoint>().Where(point => point.PointId == pointId)
            .Select(point => (Guid?)point.EquipmentId).SingleOrDefaultAsync(token);

    public Task<string?> SubsystemOfAsync(Guid equipmentId, CancellationToken token) =>
        database.Set<EquipmentItem>().Where(item => item.Id == equipmentId)
            .Select(item => item.SubsystemId).SingleOrDefaultAsync(token);

    public Task<bool> IsInAsync(Guid equipmentId, string[] subsystems, CancellationToken token) =>
        database.Set<EquipmentItem>().AnyAsync(item => item.Id == equipmentId && subsystems.Contains(item.SubsystemId), token);

    public async Task<HashSet<Guid>> PointsInAsync(IReadOnlyCollection<Guid> points, string[] subsystems, CancellationToken token) =>
        [.. await (
            from point in database.Set<EquipmentPoint>().AsNoTracking()
            join equipment in database.Set<EquipmentItem>() on point.EquipmentId equals equipment.Id
            where points.Contains(point.PointId) && subsystems.Contains(equipment.SubsystemId)
            select point.PointId).ToArrayAsync(token)];

    public Task<int> CountExistingAsync(Guid[] equipment, CancellationToken token) =>
        database.Set<EquipmentItem>().CountAsync(item => equipment.Contains(item.Id), token);
}
