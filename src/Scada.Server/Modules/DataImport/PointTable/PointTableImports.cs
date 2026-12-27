using Scada.Server.Modules.EditLocks;

namespace Scada.Server.Modules.DataImport.PointTable;

/// <summary>兩段式匯入：上傳時試跑並暫存內容（記憶體、30 分鐘），套用時以暫存內容重新檢查。</summary>
internal sealed class PointTableImports(PointTableService service, EditLockService locks, ImportStaging staging)
{
    private sealed record Preview(IReadOnlyList<PointTableRow> Rows, IReadOnlyDictionary<string, int?> Touched);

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
            staging.Keep(id, new Preview(file.Rows, outcome.Touched));
        }
        return new PointTableImportView(id, "preview", outcome.Problems, outcome.Equipment, outcome.NewAddresses);
    }

    public Task<OperationResult> ApplyAsync(Guid id, string user, string client, CancellationToken token) =>
        staging.ApplyAsync<Preview>(id, async preview =>
        {
            string? refused = null;
            PointTableService.Outcome outcome = await service.RunAsync(preview.Rows, latest =>
            {
                refused = Refusal(preview, latest, user, client);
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

            return OperationResult.Completed(new PointTableImportView(id, "applied", [], outcome.Equipment, outcome.NewAddresses));
        });

    private string? Refusal(Preview preview, PointTableService.Outcome latest, string user, string client)
    {
        if (latest.Touched.Count != preview.Touched.Count
            || latest.Touched.Any(item => !preview.Touched.TryGetValue(item.Key, out int? revision) || revision != item.Value))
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
}
