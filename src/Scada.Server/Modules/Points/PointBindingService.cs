using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;

namespace Scada.Server.Modules.Points;

internal sealed class PointBindingService(ScadaDbContext database, TimeProvider clock)
{
    internal sealed record Binding(Guid PointId, string Address);
    internal sealed record Change(string PreviousAddress, string Address, string Actor, DateTimeOffset ChangedAt);

    public async Task<OperationResult> ReadAsync(Guid id, CancellationToken token)
    {
        Binding? binding = await FindAsync(id, token);
        return binding is null ? OperationResult.Missing : OperationResult.Completed(binding);
    }

    public async Task<OperationResult> HistoryAsync(Guid id, CancellationToken token)
    {
        if (await FindAsync(id, token) is null)
        {
            return OperationResult.Missing;
        }

        List<Change> changes = await database.Set<PointBindingChange>().AsNoTracking()
            .Where(change => change.PointId == id).OrderByDescending(change => change.ChangedAt).ThenByDescending(change => change.Id)
            .Take(100).Select(change => new Change(change.PreviousAddress, change.Address, change.Actor, change.ChangedAt))
            .ToListAsync(token);
        return OperationResult.Completed(changes);
    }

    public async Task<OperationResult> RebindAsync(Guid id, string? expected, string? newAddress, string actor, CancellationToken token)
    {
        string? address = newAddress?.Trim();
        if (string.IsNullOrWhiteSpace(expected) || expected.Length > 128 || address is not { Length: > 0 and <= 128 }
            || address.Any(character => char.IsControl(character) || character is '/' or '\\'))
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        // Serialize the address availability check and subsequent update across concurrent rebinds.
        await database.Database.ExecuteSqlRawAsync("LOCK TABLE scada_point_bindings IN SHARE ROW EXCLUSIVE MODE", token);
        Binding? binding = await FindAsync(id, token);
        if (binding is null)
        {
            return OperationResult.Missing;
        }
        if (!string.Equals(binding.Address, expected, StringComparison.Ordinal))
        {
            return OperationResult.Conflict;
        }
        if (string.Equals(binding.Address, address, StringComparison.Ordinal))
        {
            return OperationResult.Completed(binding);
        }

        IQueryable<EquipmentData.PointBinding> bindings = SimulationBindings();
        if (await bindings.AnyAsync(candidate => candidate.PointId != id && candidate.Address == address, token))
        {
            return OperationResult.Conflict;
        }

        await database.Set<EquipmentData.PointBinding>().Where(candidate => candidate.PointId == id)
            .ExecuteUpdateAsync(setters => setters.SetProperty(candidate => candidate.Address, address), token);
        database.Add(new PointBindingChange(Guid.NewGuid(), id, binding.Address, address, actor, clock.GetUtcNow()));
        await database.SaveChangesAsync(token);
        await transaction.CommitAsync(token);
        return OperationResult.Completed(new Binding(id, address));
    }

    private Task<Binding?> FindAsync(Guid id, CancellationToken token) =>
        SimulationBindings().Where(binding => binding.PointId == id)
            .Select(binding => new Binding(binding.PointId, binding.Address)).SingleOrDefaultAsync(token);

    private IQueryable<EquipmentData.PointBinding> SimulationBindings() =>
        from binding in database.Set<EquipmentData.PointBinding>().AsNoTracking()
        join point in database.Set<EquipmentData.Point>() on binding.PointId equals point.Id
        join device in database.Set<EquipmentData.Device>() on point.DeviceId equals device.Id
        where !point.IsCalculated && device.Protocol == "simulation"
        select binding;
}
