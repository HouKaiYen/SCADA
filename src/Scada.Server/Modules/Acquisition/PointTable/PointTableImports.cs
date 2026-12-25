using Microsoft.Extensions.Caching.Memory;
using Scada.Server.Modules.EditLocks;

namespace Scada.Server.Modules.Acquisition.PointTable;

/// <summary>兩段式匯入：上傳時試跑並暫存內容（記憶體、30 分鐘），套用時以暫存內容重新檢查。</summary>
internal sealed class PointTableImports(PointTableService service, EditLockService locks, IMemoryCache cache)
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(30);

    /// <summary>Applying 以 Interlocked 切換，同一筆匯入同時只有一個套用請求能進行。</summary>
    private sealed class Entry(IReadOnlyList<PointTableRow> rows, IReadOnlyDictionary<string, int?> touched)
    {
        private int applying;

        public IReadOnlyList<PointTableRow> Rows { get; } = rows;
        public IReadOnlyDictionary<string, int?> Touched { get; } = touched;
        public bool TryBeginApply() => Interlocked.CompareExchange(ref applying, 1, 0) == 0;
        public void Release() => Volatile.Write(ref applying, 0);
    }

    public async Task<PointTableImportView> CreateAsync(PointTableFile file, CancellationToken token)
    {
        Guid id = Guid.NewGuid();
        if (file.Problems.Count > 0)
        {
            return new PointTableImportView(id, "preview", file.Problems, [], 0);
        }

        PointTableService.Outcome outcome = await service.RunAsync(file.Rows, null, token);
        if (outcome.Problems.Count == 0)
        {
            cache.Set(Key(id), new Entry(file.Rows, outcome.Touched), Lifetime);
        }
        return new PointTableImportView(id, "preview", outcome.Problems, outcome.Equipment, outcome.NewAddresses);
    }

    public async Task<OperationResult> ApplyAsync(Guid id, string user, string client, CancellationToken token)
    {
        if (!cache.TryGetValue(Key(id), out Entry? entry))
        {
            return OperationResult.Missing;
        }
        if (!entry!.TryBeginApply())
        {
            return OperationResult.ConflictBecause("importApplied", "此匯入已套用或正在套用。");
        }

        string? refused = null;
        bool applied = false;
        try
        {
            PointTableService.Outcome outcome = await service.RunAsync(entry.Rows, latest =>
            {
                refused = Refusal(entry, latest, user, client);
                return refused is null;
            }, token);
            if (refused is not null)
            {
                return OperationResult.ConflictBecause("importOutdated", refused);
            }
            if (outcome.Problems.Count > 0)
            {
                return OperationResult.ConflictBecause("importOutdated", "預覽後資料已變更，這份點表不能再套用，請重新匯入。");
            }

            applied = true;
            return OperationResult.Completed(new PointTableImportView(id, "applied", [], outcome.Equipment, outcome.NewAddresses));
        }
        finally
        {
            if (!applied)
            {
                entry.Release();
            }
        }
    }

    private string? Refusal(Entry entry, PointTableService.Outcome latest, string user, string client)
    {
        if (latest.Touched.Count != entry.Touched.Count
            || latest.Touched.Any(item => !entry.Touched.TryGetValue(item.Key, out int? revision) || revision != item.Value))
        {
            return "預覽後設備已被修改，請重新匯入確認內容。";
        }

        HashSet<string> wanted = [.. latest.EquipmentIds.Select(item => item.ToString())];
        EditLock? holder = locks.List(EditLockKind.Equipment)
            .FirstOrDefault(item => wanted.Contains(item.Key.Id) && (item.User != user || item.Client != client));
        if (holder is null)
        {
            return null;
        }

        return holder.User == user
            ? "你正在另一個視窗編輯點表中的設備，請先在那裡完成，或在該設備按「接手編輯」後重新匯入。"
            : $"「{holder.User}」正在編輯點表中的設備，請等對方完成。";
    }

    private static string Key(Guid id) => "point-table-import:" + id;
}
