using Scada.Server.Modules.Realtime;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Licensing;

namespace Scada.Server.Modules.DataImport.DeviceImport;

/// <summary>
/// 整批匯入：在單一交易中依序呼叫通訊設備、位址、設備、點位與電表既有的服務，沿用它們的驗證。
/// 一步失敗仍繼續檢查其餘內容以一次回報；有任何問題或只是預覽時整批回滾。
/// 分兩段：建立時試跑並暫存內容（記憶體、30 分鐘），套用時以暫存內容重新檢查。
/// </summary>
internal sealed class DeviceImportService(ScadaDbContext database, DeviceImportProtocols protocols,
    EquipmentService equipment, EquipmentPointService points, MeterService meters, ScreenPointCache screens, PointQuota quota,
    IPointAlarms alarms, ImportStaging staging)
{
    private const int MaxEquipment = 64;
    private const int MaxPoints = 500;

    internal sealed record Outcome(DeviceImportProblem[] Problems, DeviceImportSummary Summary, Guid? ModuleId);

    public async Task<DeviceImportView> CreateAsync(DeviceImportInput input, CancellationToken token)
    {
        Outcome outcome = await RunAsync(input, commit: false, token);
        Guid id = Guid.NewGuid();
        staging.Keep(id, input);
        return new DeviceImportView(id, "preview", outcome.Problems, outcome.Summary);
    }

    public Task<OperationResult> ApplyAsync(Guid id, CancellationToken token) =>
        staging.ApplyAsync<DeviceImportInput>(id, async input =>
        {
            Outcome outcome = await RunAsync(input, commit: true, token);
            if (outcome.Problems.Length > 0)
            {
                ValidationFailure failure = new();
                foreach (DeviceImportProblem problem in outcome.Problems)
                {
                    failure.Add(problem.Path, problem.Message);
                }
                return OperationResult.Rejected(failure);
            }

            return OperationResult.Completed(new DeviceImportView(id, "applied", [], outcome.Summary, outcome.ModuleId));
        });

    /// <param name="commit">false 為預覽：照樣執行全部步驟後回滾。</param>
    public async Task<Outcome> RunAsync(DeviceImportInput input, bool commit, CancellationToken token)
    {
        DeviceImportRun run = new(database);
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        int before = await quota.BeginAsync(token);
        await ImportAsync(input, run, token);
        if (run.Problems.Count == 0 && await quota.CheckAsync(before, token) is { } problem)
        {
            run.Add("", problem);
        }
        if (commit && run.Problems.Count == 0)
        {
            await transaction.CommitAsync(token);
            screens.Invalidate();
            await alarms.PublishAsync();
        }
        else
        {
            await transaction.RollbackAsync(token);
        }

        database.ChangeTracker.Clear();
        return new Outcome([.. run.Problems],
            new DeviceImportSummary(run.Connections, run.Modules, run.Equipment, run.Points), run.ModuleId);
    }

    private async Task ImportAsync(DeviceImportInput input, DeviceImportRun run, CancellationToken token)
    {
        if (input.Addresses is { } addresses)
        {
            if (input.Bacnet is not null || input.Connection?.Id is null || input.Module is not { Id: null }
                || input.Equipment is { Length: > 0 })
            {
                run.Add("addresses", "只建立位址時，須在既有連線新增通訊模組，且不可同時匯入設備");
                return;
            }

            await protocols.Modbus.CreateWithAddressesAsync(input, addresses, run, token);
            return;
        }

        if (input.Equipment is not { Length: > 0 and <= MaxEquipment } items || items.Any(item => item is null))
        {
            run.Add("equipment", $"設備須為 1–{MaxEquipment} 台");
            return;
        }

        DeviceImportProtocol protocol = protocols.For(input.Bacnet is not null);
        Guid? deviceId = await protocol.DeviceAsync(input, run, token);
        run.ModuleId = deviceId;
        for (int index = 0; index < items.Length; index++)
        {
            await EquipmentAsync(items[index], $"equipment[{index}]", protocol, deviceId, run, token);
        }
    }

    private async Task EquipmentAsync(ImportEquipment item, string path, DeviceImportProtocol protocol, Guid? deviceId,
        DeviceImportRun run, CancellationToken token)
    {
        string label = $"「{item.Name?.Trim()}」";
        OperationResult created = await equipment.CreateAsync(
            new EquipmentService.Create(Guid.NewGuid(), item.Name, item.SubsystemId, item.PageId, item.Icon), token);
        if (!run.Succeeded(created, path, label))
        {
            return;
        }

        run.Equipment++;
        EquipmentService.Summary summary = (EquipmentService.Summary)created.Data!;
        if (item.Points is not { Length: > 0 and <= MaxPoints } wanted)
        {
            run.Add($"{path}.points", $"{label}的點位須為 1–{MaxPoints} 個");
            return;
        }

        // 通訊設備建立失敗時仍檢查點位的類型與位址，以一次回報全部問題
        if (!Valid(wanted, protocol, path, label, run) || deviceId is not Guid device)
        {
            return;
        }

        Dictionary<(string Area, int Offset), Guid>? addresses = await AddressesAsync(protocol, device, item, path, run, token);
        if (addresses is null)
        {
            return;
        }

        ImportReferences references = new(wanted, addresses);
        PointInput[] inputs = [.. wanted.Select(references.Resolve)];
        OperationResult published = await points.PublishAsync(summary.Id,
            new PublishInput(summary.Revision, references.PointId(item.RunPointId), [], inputs), token);
        if (!run.Succeeded(published, path, label, key => Describe(key, wanted, protocol)))
        {
            return;
        }

        run.Points += inputs.Length;
        if (item.Meter is null)
        {
            return;
        }

        MeterPointInput[] measured = [.. wanted.Zip(inputs)
            .Where(pair => pair.First.MeterItem is not null)
            .Select(pair => new MeterPointInput(pair.Second.Id!.Value, pair.First.MeterItem))];
        OperationResult saved = await meters.SaveAsync(summary.Id,
            new MeterInput(0, item.Meter.Kind, device, null, null, measured), token);
        run.Succeeded(saved, $"{path}.meter", label);
    }

    /// <summary>每個點位的區段（或物件類型）與位址範圍；其餘欄位由點位發布檢查。</summary>
    private static bool Valid(ImportPoint[] wanted, DeviceImportProtocol protocol, string path, string label,
        DeviceImportRun run)
    {
        bool valid = true;
        for (int index = 0; index < wanted.Length; index++)
        {
            ImportPoint? point = wanted[index];
            if (point?.Settings?.Decode is null || !protocol.Accepts(point) || !RelatedValid(point, protocol))
            {
                run.Add($"{path}.points[{index}]", $"{label}第 {index + 1} 個點位的{protocol.InvalidAddress}");
                valid = false;
            }
        }

        return valid;
    }

    /// <summary>另外用到的位址都是單一位址，不受點位的資料型別影響。</summary>
    private static bool RelatedValid(ImportPoint point, DeviceImportProtocol protocol) =>
        (point.Related ?? []).All(item => item is not null && protocol.Accepts(
            new ImportPoint(item.Area, item.Offset, null, point.Settings! with { Decode = new DecodeInput("direct") })));

    /// <summary>在通訊設備上補齊這台設備用到的位址（已有的沿用），回傳區段與位移對應的位址識別碼。</summary>
    private static async Task<Dictionary<(string Area, int Offset), Guid>?> AddressesAsync(DeviceImportProtocol protocol,
        Guid deviceId, ImportEquipment item, string path, DeviceImportRun run, CancellationToken token)
    {
        Dictionary<(string Area, int Offset), string> notes = [];
        foreach (ImportPoint point in item.Points!)
        {
            protocol.Occupy(notes, point.Area!, point.Offset, point.Settings!.Decode!,
                $"{item.Name?.Trim()} {point.Settings.Name?.Trim()}");
        }
        foreach (ImportAddress related in item.Points.SelectMany(point => point.Related ?? []))
        {
            notes.TryAdd((related.Area!, related.Offset), "");
        }

        if (!await protocol.AddInBatchesAsync(deviceId, notes,
            added => run.Succeeded(added, $"{path}.points", $"「{item.Name?.Trim()}」的位址"), token))
        {
            return null;
        }

        return await protocol.AddressesAsync(deviceId, token);
    }

    /// <summary>欄位路徑 points[i]… 換成「點位名稱（位址）」。</summary>
    private static string Describe(string key, ImportPoint[] wanted, DeviceImportProtocol protocol)
    {
        if (PointPath.Index(key) is not { } index || index >= wanted.Length)
        {
            return "";
        }

        ImportPoint point = wanted[index];
        return $"的「{point.Settings!.Name?.Trim()}」（{protocol.Format(point.Area!, point.Offset)}）";
    }
}
