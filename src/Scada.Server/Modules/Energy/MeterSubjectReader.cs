using Scada.Server.Modules.Energy.VirtualMeters;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Energy;

/// <summary>可選為比較對象或計費表的對象：實體表或虛擬電表（Members 為組成它的實體表）。</summary>
internal sealed record MeterSubject(Guid Id, string Name, bool Virtual, Guid[] Members);

/// <summary>列出可選的水電表與虛擬電表，並決定計費表；歷史、比較、用量與報表共用。</summary>
internal sealed class MeterSubjectReader(ScadaDbContext database, VirtualMeterService virtualMeters)
{
    /// <summary>虛擬電表在前，實體表依卡片順序。</summary>
    public async Task<List<MeterSubject>> ListAsync(string kind, CancellationToken token)
    {
        Dictionary<Guid, int> positions = await database.Set<MeterCardPosition>().AsNoTracking()
            .Where(item => item.Kind == kind).ToDictionaryAsync(item => item.EquipmentId, item => item.Position, token);
        List<MeterSubject> subjects = kind == MeterCatalog.Electric
            ? [.. (await virtualMeters.ListAsync(token)).Select(item => new MeterSubject(item.Id, item.Name, true, item.MemberIds))]
            : [];
        subjects.AddRange((await MeterListReader.ReadAsync(database, token)).Where(item => item.Kind == kind)
            .OrderBy(item => positions.GetValueOrDefault(item.EquipmentId, int.MaxValue))
            .Select(item => new MeterSubject(item.EquipmentId, item.Name, false, [item.EquipmentId])));
        return subjects;
    }

    /// <summary>指定的計費表；未指定時，電表為名為「全部」的虛擬電表，否則為第一個實體表。</summary>
    public async Task<MeterSubject?> BillingAsync(string kind, CancellationToken token)
    {
        TariffSettings? saved = await database.Set<TariffSettings>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Kind == kind, token);
        Guid? chosen = saved?.BillingEquipmentId ?? saved?.BillingVirtualMeterId;
        List<MeterSubject> subjects = await ListAsync(kind, token);
        return subjects.FirstOrDefault(item => item.Id == chosen)
            ?? subjects.FirstOrDefault(item => item.Virtual && item.Name == "全部")
            ?? subjects.FirstOrDefault(item => !item.Virtual);
    }
}
