namespace Scada.Server.Modules.DataImport.DeviceImport;

/// <summary>兩段式匯入：建立時試跑並暫存內容（記憶體、30 分鐘），套用時以暫存內容重新檢查。</summary>
internal sealed class DeviceImports(DeviceImportService service, ImportStaging staging)
{
    public async Task<DeviceImportView> CreateAsync(DeviceImportInput input, CancellationToken token)
    {
        DeviceImportService.Outcome outcome = await service.RunAsync(input, commit: false, token);
        Guid id = Guid.NewGuid();
        staging.Keep(id, input);
        return new DeviceImportView(id, "preview", outcome.Problems, outcome.Summary);
    }

    public Task<OperationResult> ApplyAsync(Guid id, CancellationToken token) =>
        staging.ApplyAsync<DeviceImportInput>(id, async input =>
        {
            DeviceImportService.Outcome outcome = await service.RunAsync(input, commit: true, token);
            if (outcome.Problems.Length > 0)
            {
                ValidationFailure failure = new();
                foreach (DeviceImportProblem problem in outcome.Problems)
                {
                    failure.Add(problem.Path, problem.Message);
                }
                return OperationResult.Rejected(failure);
            }

            return OperationResult.Completed(new DeviceImportView(id, "applied", [], outcome.Summary));
        });
}
