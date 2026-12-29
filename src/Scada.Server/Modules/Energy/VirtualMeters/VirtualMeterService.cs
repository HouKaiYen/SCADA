using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;

namespace Scada.Server.Modules.Energy.VirtualMeters;

/// <summary>Items 為卡片顯示項目（MeterCatalog.VirtualItems），null 代表全部顯示。</summary>
internal sealed record VirtualMeterInput(int Revision, string? Name, Guid[]? MemberIds, string[]? Items);

internal sealed record VirtualMeterView(Guid Id, int Revision, string Name, Guid[] MemberIds, string[] Items);

internal sealed class VirtualMeterService(ScadaDbContext database)
{
    private const int MaxName = 160;

    public async Task<VirtualMeterView[]> ListAsync(CancellationToken token)
    {
        return await ViewsAsync(await database.Set<VirtualMeter>().AsNoTracking()
            .OrderBy(item => item.Name).ThenBy(item => item.Id).ToListAsync(token), token);
    }

    public async Task<OperationResult> GetAsync(Guid id, CancellationToken token)
    {
        VirtualMeter? meter = await database.Set<VirtualMeter>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == id, token);
        return meter is null
            ? OperationResult.Missing
            : OperationResult.Completed((await ViewsAsync([meter], token))[0]);
    }

    public async Task<OperationResult> SaveAsync(Guid id, VirtualMeterInput input, CancellationToken token)
    {
        string name = input.Name?.Trim() ?? "";
        Guid[] members = [.. (input.MemberIds ?? []).Distinct()];
        ValidationFailure failure = new();
        if (id == Guid.Empty || input.Revision < 0)
        {
            failure.Add("", "識別碼或修訂號不正確");
        }

        if (name.Length is 0 or > MaxName)
        {
            failure.Add("name", $"名稱必填且不超過 {MaxName} 字");
        }

        if (input.Items is { } items && (items.Length == 0 || !items.All(MeterCatalog.VirtualItems.Contains)))
        {
            failure.Add("items", "請至少選一個虛擬電表可顯示的項目");
        }

        HashSet<Guid> electric = [.. (await MeterListReader.ReadAsync(database, token))
            .Where(item => item.Kind == MeterCatalog.Electric).Select(item => item.EquipmentId)];
        if (members.Length == 0)
        {
            failure.Add("memberIds", "請至少選一顆電表");
        }
        else if (!members.All(electric.Contains))
        {
            failure.Add("memberIds", "成員只能是存在的實體電表");
        }

        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        VirtualMeter? meter = await database.Set<VirtualMeter>().FindAsync([id], token);
        if ((meter?.Revision ?? 0) != input.Revision)
        {
            return OperationResult.Conflict;
        }

        if (await database.Set<VirtualMeter>().AnyAsync(item => item.Id != id && item.Name == name, token))
        {
            return NameTaken;
        }

        if (meter is null)
        {
            meter = new VirtualMeter { Id = id, Name = name };
            database.Add(meter);
        }

        meter.Name = name;
        string[] shown = input.Items ?? MeterCatalog.VirtualItems;
        meter.ShowPower = shown.Contains(MeterCatalog.Power);
        meter.ShowReactivePower = shown.Contains(MeterCatalog.ReactivePower);
        meter.ShowPowerFactor = shown.Contains(MeterCatalog.PowerFactor);
        meter.ShowEnergy = shown.Contains(MeterCatalog.Energy);
        meter.Revision = input.Revision + 1;

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        await database.Set<VirtualMeterMember>().Where(item => item.VirtualMeterId == id).ExecuteDeleteAsync(token);
        database.AddRange(members.Select(member => new VirtualMeterMember { VirtualMeterId = id, EquipmentId = member }));
        if (!await DatabaseWrites.TrySaveAsync(database, token))
        {
            return OperationResult.Conflict;
        }

        await transaction.CommitAsync(token);
        return await GetAsync(id, token);
    }

    public async Task<OperationResult> DeleteAsync(Guid id, int revision, CancellationToken token)
    {
        VirtualMeter? meter = await database.Set<VirtualMeter>().FindAsync([id], token);
        if (meter is null)
        {
            return OperationResult.Missing;
        }

        if (meter.Revision != revision)
        {
            return OperationResult.Conflict;
        }

        if (await database.Set<DemandSheddingSettings>().AnyAsync(item => item.SourceVirtualMeterId == id, token))
        {
            return OperationResult.ConflictBecause("inUse", "這個虛擬電表是需量卸載的需量來源，請先在需量卸載設定改用其他電表。");
        }

        database.Remove(meter);
        return await DatabaseWrites.TrySaveAsync(database, token) ? OperationResult.Applied : OperationResult.Conflict;
    }

    private static OperationResult NameTaken => OperationResult.ConflictBecause("nameTaken", "已有同名的虛擬電表。");

    /// <summary>已改為水表或移出能源管理的成員不列出。</summary>
    private async Task<VirtualMeterView[]> ViewsAsync(List<VirtualMeter> meters, CancellationToken token)
    {
        Guid[] ids = [.. meters.Select(meter => meter.Id)];
        List<MeterListReader.Entry> electric = [.. (await MeterListReader.ReadAsync(database, token))
            .Where(item => item.Kind == MeterCatalog.Electric)];
        ILookup<Guid, Guid> members = (await database.Set<VirtualMeterMember>().AsNoTracking()
                .Where(item => ids.Contains(item.VirtualMeterId)).ToListAsync(token))
            .ToLookup(item => item.VirtualMeterId, item => item.EquipmentId);
        return [.. meters.Select(meter => new VirtualMeterView(meter.Id, meter.Revision, meter.Name,
            [.. electric.Select(item => item.EquipmentId).Intersect(members[meter.Id])],
            [.. MeterCatalog.VirtualItems.Where(item => item switch
            {
                MeterCatalog.Power => meter.ShowPower,
                MeterCatalog.ReactivePower => meter.ShowReactivePower,
                MeterCatalog.PowerFactor => meter.ShowPowerFactor,
                _ => meter.ShowEnergy
            })]))];
    }
}
