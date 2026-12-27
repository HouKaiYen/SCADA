using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Energy.DemandShedding;

/// <summary>需量卸載的需量來源電表不可刪除。</summary>
internal sealed class DemandSourceGuard(ScadaDbContext database) : IEquipmentDeletionGuard
{
    public async Task<OperationResult?> CheckAsync(Guid equipmentId, CancellationToken token) =>
        // 設備列已鎖定，外鍵會擋下同時把它選為來源的儲存
        await database.Set<DemandSheddingSettings>().AnyAsync(settings => settings.SourceEquipmentId == equipmentId, token)
            ? OperationResult.ConflictBecause("inUse", "這個電表是需量卸載的需量來源，請先在需量卸載設定改用其他電表。")
            : null;
}
