using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;

namespace Scada.Server.Modules.Points;

internal sealed class PointBindingService(ScadaDbContext database, TimeProvider clock)
{
    internal sealed record Binding(Guid PointId, string Address);
    internal sealed record Change(string PreviousAddress, string Address, string Actor, DateTimeOffset ChangedAt);
    internal sealed record ImportRow(int RowNumber, Guid? PointId, string ExpectedAddress, string Address, string? Error);

    public async Task<OperationResult> ImportAsync(IReadOnlyList<PointBindingImport.Row> rows, string? actor,
        CancellationToken token)
    {
        await using IDbContextTransaction? transaction = actor is null ? null : await database.Database.BeginTransactionAsync(token);
        if (transaction is not null)
        {
            await database.Database.ExecuteSqlRawAsync("LOCK TABLE scada_point_bindings IN SHARE ROW EXCLUSIVE MODE", token);
        }

        ImportRow[] candidates = rows.Select(row => new ImportRow(row.RowNumber,
            Guid.TryParse(row.PointId, out Guid id) && id != Guid.Empty ? id : null, row.ExpectedAddress, row.Address.Trim(), null)).ToArray();
        Guid[] ids = candidates.Where(row => row.PointId.HasValue).Select(row => row.PointId!.Value).Distinct().ToArray();
        string[] addresses = candidates.Select(row => row.Address).Distinct(StringComparer.Ordinal).ToArray();
        List<EquipmentData.PointBinding> relevant = await SimulationBindings()
            .Where(binding => ids.Contains(binding.PointId) || addresses.Contains(binding.Address)).ToListAsync(token);
        Dictionary<Guid, string> current = relevant.ToDictionary(binding => binding.PointId, binding => binding.Address);
        ILookup<string, Guid> owners = relevant.ToLookup(binding => binding.Address, binding => binding.PointId, StringComparer.Ordinal);
        HashSet<Guid?> duplicatePoints = candidates.GroupBy(row => row.PointId).Where(group => group.Count() > 1).Select(group => group.Key).ToHashSet();
        HashSet<string> duplicateAddresses = candidates.GroupBy(row => row.Address, StringComparer.Ordinal)
            .Where(group => group.Count() > 1).Select(group => group.Key).ToHashSet(StringComparer.Ordinal);

        ImportRow[] results = candidates.Select(row => row with { Error = Issue(row) }).ToArray();
        bool valid = results.All(row => row.Error is null);
        if (transaction is not null && valid)
        {
            foreach (ImportRow row in results.Where(row => row.ExpectedAddress != row.Address))
            {
                Guid pointId = row.PointId!.Value;
                await database.Set<EquipmentData.PointBinding>().Where(binding => binding.PointId == pointId)
                    .ExecuteUpdateAsync(setters => setters.SetProperty(binding => binding.Address, row.Address), token);
                database.Add(new PointBindingChange(Guid.NewGuid(), pointId, row.ExpectedAddress, row.Address, actor!, clock.GetUtcNow()));
            }
            await database.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
        }
        object response = new
        {
            valid,
            published = transaction is not null && valid,
            rows = results.Select(row => new
            {
                row.RowNumber,
                row.PointId,
                row.ExpectedAddress,
                row.Address,
                row.Error,
                referencesPath = row.PointId is Guid id && current.ContainsKey(id) ? $"/api/points/{id}/references" : null
            })
        };
        return actor is not null && !valid ? new OperationResult(OperationStatus.Conflict, response) : OperationResult.Completed(response);

        string? Issue(ImportRow row)
        {
            if (row.PointId is not Guid pointId || !ValidAddress(row.ExpectedAddress, row.Address))
            {
                return "invalidRow";
            }
            if (duplicatePoints.Contains(pointId) || duplicateAddresses.Contains(row.Address))
            {
                return "duplicateRow";
            }
            if (!current.TryGetValue(pointId, out string? address))
            {
                return "unsupportedPoint";
            }
            if (address != row.ExpectedAddress)
            {
                return "staleAddress";
            }
            return owners[row.Address].Any(owner => owner != pointId) && address != row.Address ? "addressInUse" : null;
        }
    }

    public async Task<OperationResult> ReadAsync(Guid id, CancellationToken token)
    {
        Binding? binding = await FindAsync(id, token);
        return binding is null ? OperationResult.Missing : OperationResult.Completed(binding);
    }

    public async Task<OperationResult> HistoryAsync(Guid id, CancellationToken token)
    {
        if (!await database.Set<EquipmentData.Point>().AnyAsync(point => point.Id == id && !point.IsCalculated, token))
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
        if (!ValidAddress(expected, address))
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
        database.Add(new PointBindingChange(Guid.NewGuid(), id, binding.Address, address!, actor, clock.GetUtcNow()));
        await database.SaveChangesAsync(token);
        await transaction.CommitAsync(token);
        return OperationResult.Completed(new Binding(id, address!));
    }

    private static bool ValidAddress(string? expected, string? address) =>
        !string.IsNullOrWhiteSpace(expected) && expected.Length <= 128 && address is { Length: > 0 and <= 128 }
        && !address.Any(character => char.IsControl(character) || character is '/' or '\\');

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
