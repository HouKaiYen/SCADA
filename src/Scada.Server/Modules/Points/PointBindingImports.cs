using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Caching.Memory;

namespace Scada.Server.Modules.Points;

/// <summary>由使用端定義的匯入檢查與套用操作；actor 為 null 只檢查，有值才寫入。</summary>
internal interface IPointBindingImportTarget
{
    Task<OperationResult> ImportAsync(string? protocol, IReadOnlyList<PointBindingImport.Row> rows, string? actor,
        CancellationToken token);
}

internal sealed class PointBindingImportTarget(PointBindingService bindings, ProtocolPointBindings protocols) : IPointBindingImportTarget
{
    public Task<OperationResult> ImportAsync(string? protocol, IReadOnlyList<PointBindingImport.Row> rows, string? actor,
        CancellationToken token)
    {
        return protocol is "modbus" or "bacnet"
            ? protocols.ImportAsync(protocol, rows, actor, token)
            : bindings.ImportAsync(rows, actor, token);
    }
}

/// <summary>
/// 兩段式匯入：建立時檢查並暫存內容（記憶體、30 分鐘），套用時以暫存內容重新比對正式資料。
/// 每列的 expectedAddress 即建立時讀到的正式資料狀態；套用時與現況不符就整批 409。
/// </summary>
internal sealed class PointBindingImports(IPointBindingImportTarget target, IMemoryCache cache, TimeProvider clock)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(30);

    /// <summary>暫存的匯入內容；Phase 以 Interlocked 切換，確保同一筆匯入同時只有一個套用請求能進行。</summary>
    private sealed class Entry(string? protocol, IReadOnlyList<PointBindingImport.Row> rows, DateTimeOffset expiresAt)
    {
        private const int Idle = 0;
        private const int Applying = 1;
        private const int Applied = 2;
        private int phase;

        public string? Protocol { get; } = protocol;
        public IReadOnlyList<PointBindingImport.Row> Rows { get; } = rows;
        public DateTimeOffset ExpiresAt { get; } = expiresAt;

        /// <summary>原子地從閒置轉為套用中；已套用或另一請求正在套用時回傳 false。</summary>
        public bool TryBeginApply() => Interlocked.CompareExchange(ref phase, Applying, Idle) == Idle;

        public void FinishApply(bool succeeded) => Volatile.Write(ref phase, succeeded ? Applied : Idle);
    }

    public async Task<OperationResult> CreateAsync(string? protocol, IReadOnlyList<PointBindingImport.Row> rows,
        CancellationToken token)
    {
        OperationResult checkedRows = await target.ImportAsync(protocol, rows, null, token);
        Guid id = Guid.NewGuid();
        cache.Set(Key(id), new Entry(protocol, rows, clock.GetUtcNow() + Lifetime),
            new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = Lifetime });
        return OperationResult.Created(Describe(id, "preview", checkedRows.Data));
    }

    public async Task<OperationResult> ApplyAsync(Guid id, string actor, CancellationToken token)
    {
        if (!cache.TryGetValue(Key(id), out Entry? entry) || entry!.ExpiresAt <= clock.GetUtcNow())
        {
            cache.Remove(Key(id));
            return OperationResult.Missing;
        }
        if (!entry.TryBeginApply())
        {
            return OperationResult.ConflictBecause("importApplied", "此匯入已套用，請重新上傳點表。");
        }

        OperationResult result;
        try
        {
            result = await target.ImportAsync(entry.Protocol, entry.Rows, actor, token);
        }
        catch
        {
            entry.FinishApply(false);
            throw;
        }

        entry.FinishApply(result.Status == OperationStatus.Completed);
        if (result.Status != OperationStatus.Completed)
        {
            return result.Status == OperationStatus.Conflict && result.Data is not null
                ? new OperationResult(OperationStatus.Conflict, Describe(id, "preview", result.Data))
                : result;
        }
        return OperationResult.Completed(Describe(id, "applied", result.Data));
    }

    private static string Key(Guid id) => "point-binding-import:" + id;

    private static JsonObject Describe(Guid id, string status, object? report)
    {
        JsonObject body = new() { ["id"] = id.ToString(), ["status"] = status };
        if (JsonSerializer.SerializeToNode(report, JsonSerializerOptions.Web) is JsonObject fields)
        {
            foreach (KeyValuePair<string, JsonNode?> field in fields)
            {
                body[field.Key] = field.Value?.DeepClone();
            }
        }
        return body;
    }
}
