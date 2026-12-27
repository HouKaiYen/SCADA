using Microsoft.Extensions.Caching.Memory;

namespace Scada.Server.Modules.DataImport;

/// <summary>兩段式匯入的暫存：預覽過的內容留在記憶體 30 分鐘，同一筆匯入只能成功套用一次。</summary>
internal sealed class ImportStaging(IMemoryCache cache)
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(30);

    /// <summary>applying 以 Interlocked 切換，同一筆匯入同時只有一個套用請求能進行。</summary>
    private sealed class Entry<T>(T content)
    {
        private int applying;

        public T Content { get; } = content;
        public bool TryBeginApply() => Interlocked.CompareExchange(ref applying, 1, 0) == 0;
        public void Release() => Volatile.Write(ref applying, 0);
    }

    public void Keep<T>(Guid id, T content) => cache.Set(Key<T>(id), new Entry<T>(content), Lifetime);

    /// <summary>套用暫存內容；沒有套用完成（結果不是完成或發生例外）時可以再套用一次。</summary>
    public async Task<OperationResult> ApplyAsync<T>(Guid id, Func<T, Task<OperationResult>> apply)
    {
        if (!cache.TryGetValue(Key<T>(id), out Entry<T>? entry))
        {
            return OperationResult.Missing;
        }

        if (!entry!.TryBeginApply())
        {
            return OperationResult.ConflictBecause("importApplied", "此匯入已套用或正在套用。");
        }

        bool applied = false;
        try
        {
            OperationResult result = await apply(entry.Content);
            applied = result.Status == OperationStatus.Completed;
            return result;
        }
        finally
        {
            if (!applied)
            {
                entry.Release();
            }
        }
    }

    /// <summary>不同匯入的內容型別不同，拿別種匯入的編號套用會視為不存在。</summary>
    private static (Type, Guid) Key<T>(Guid id) => (typeof(T), id);
}
