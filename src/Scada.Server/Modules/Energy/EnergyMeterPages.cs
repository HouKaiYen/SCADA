using Scada.Server.Database;
using Scada.Server.Modules.Energy.Meters;

namespace Scada.Server.Modules.Energy;

/// <summary>能源管理水電表頁的範圍，供監控畫面彙整使用。</summary>
internal static class EnergyMeterPages
{
    public const string Subsystem = MeterCatalog.Subsystem;

    public static bool IsKind(string kind) => MeterCatalog.IsKind(kind);

    /// <summary>該類型全部水電表的設備。</summary>
    public static async Task<HashSet<Guid>> EquipmentOfKindAsync(ScadaDbContext database, string kind, CancellationToken token) =>
        [.. (await MeterDirectory.ReadAsync(database, token)).Where(meter => meter.Kind == kind).Select(meter => meter.EquipmentId)];
}
