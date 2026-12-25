using Microsoft.Extensions.Caching.Memory;

namespace Scada.Server.Modules.Acquisition.DeviceImport;

/// <summary>兩段式匯入：建立時試跑並暫存內容（記憶體、30 分鐘），套用時以暫存內容重新檢查。</summary>
internal sealed class DeviceImports(DeviceImportService service, IMemoryCache cache)
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(30);

    /// <summary>Applying 以 Interlocked 切換，同一筆匯入同時只有一個套用請求能進行。</summary>
    private sealed class Entry(DeviceImportInput input)
    {
        private int applying;

        public DeviceImportInput Input { get; } = input;
        public bool TryBeginApply() => Interlocked.CompareExchange(ref applying, 1, 0) == 0;
        public void Release() => Volatile.Write(ref applying, 0);
    }

    public async Task<DeviceImportView> CreateAsync(DeviceImportInput input, CancellationToken token)
    {
        DeviceImportService.Outcome outcome = await service.RunAsync(input, commit: false, token);
        Guid id = Guid.NewGuid();
        cache.Set(Key(id), new Entry(input), Lifetime);
        return new DeviceImportView(id, "preview", outcome.Problems, outcome.Summary);
    }

    public async Task<OperationResult> ApplyAsync(Guid id, CancellationToken token)
    {
        if (!cache.TryGetValue(Key(id), out Entry? entry))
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
            DeviceImportService.Outcome outcome = await service.RunAsync(entry.Input, commit: true, token);
            if (outcome.Problems.Length > 0)
            {
                ValidationFailure failure = new();
                foreach (DeviceImportProblem problem in outcome.Problems)
                {
                    failure.Add(problem.Path, problem.Message);
                }
                return OperationResult.Rejected(failure);
            }

            applied = true;
            return OperationResult.Completed(new DeviceImportView(id, "applied", [], outcome.Summary));
        }
        finally
        {
            if (!applied)
            {
                entry.Release();
            }
        }
    }

    private static string Key(Guid id) => "device-import:" + id;
}
