using System.Collections.Concurrent;

namespace Scada.Server.Modules.Communication;

/// <summary>採集最近一次對某位址讀到的原始值或失敗原因。</summary>
internal sealed record RawReading(string Area, int Address, DateTime ReadAt, double? Value, CommunicationFailure? Failure);

/// <summary>
/// 採集快取：保存各已啟用位址最近一次的原始讀取結果（只在記憶體，不寫入資料庫），
/// 供位址原始值快照使用，避免為已被採集的位址重複讀取設備。
/// </summary>
internal sealed class RawReadingCache
{
    private readonly ConcurrentDictionary<Guid, RawReading> readings = new();

    public void Record(Guid pointId, RawReading reading) => readings[pointId] = reading;

    /// <summary>取得位址最近的採集結果；位址已被改到其他區段或偏移時視為沒有。</summary>
    public RawReading? Latest(Guid pointId, string area, int address) =>
        readings.TryGetValue(pointId, out RawReading? reading) && reading.Area == area && reading.Address == address
            ? reading : null;

    /// <summary>移除不再被採集的位址，避免舊結果殘留。</summary>
    public void Forget(IReadOnlySet<Guid> collecting)
    {
        foreach (Guid id in readings.Keys.Where(id => !collecting.Contains(id)))
        {
            readings.TryRemove(id, out _);
        }
    }
}
