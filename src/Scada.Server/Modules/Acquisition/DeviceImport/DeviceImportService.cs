using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Screens;

namespace Scada.Server.Modules.Acquisition.DeviceImport;

/// <summary>
/// 整批匯入：在單一交易中依序呼叫連線、模組、位址、設備、點位與電表既有的服務，沿用它們的驗證。
/// 一步失敗仍繼續檢查其餘內容以一次回報；有任何問題或只是預覽時整批回滾。
/// </summary>
internal sealed class DeviceImportService(ScadaDbContext database, ModbusConfigurationService configuration,
    EquipmentService equipment, EquipmentPointService points, MeterService meters, ScreenPointCache screens)
{
    private const int MaxEquipment = 64;
    private const int MaxPoints = 500;
    private const int MaxAddressBatch = 500;
    private static readonly string[] Areas = ["coil", "discreteInput", "inputRegister", "holdingRegister"];

    internal sealed record Outcome(DeviceImportProblem[] Problems, DeviceImportSummary Summary);

    private sealed class Run
    {
        public List<DeviceImportProblem> Problems { get; } = [];
        public int Connections { get; set; }
        public int Modules { get; set; }
        public int Equipment { get; set; }
        public int Points { get; set; }

        public void Add(string path, string message) => Problems.Add(new DeviceImportProblem(path, message));
    }

    /// <param name="commit">false 為預覽：照樣執行全部步驟後回滾。</param>
    public async Task<Outcome> RunAsync(DeviceImportInput input, bool commit, CancellationToken token)
    {
        Run run = new();
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        await ImportAsync(input, run, token);
        if (commit && run.Problems.Count == 0)
        {
            await transaction.CommitAsync(token);
            screens.Invalidate();
        }
        else
        {
            await transaction.RollbackAsync(token);
        }

        database.ChangeTracker.Clear();
        return new Outcome([.. run.Problems],
            new DeviceImportSummary(run.Connections, run.Modules, run.Equipment, run.Points));
    }

    private async Task ImportAsync(DeviceImportInput input, Run run, CancellationToken token)
    {
        if (input.Equipment is not { Length: > 0 and <= MaxEquipment } items || items.Any(item => item is null))
        {
            run.Add("equipment", $"設備須為 1–{MaxEquipment} 台");
            return;
        }

        Guid? connectionId = await ConnectionAsync(input.Connection, run, token);
        Guid? moduleId = connectionId is Guid link ? await ModuleAsync(link, input, run, token) : null;
        for (int index = 0; index < items.Length; index++)
        {
            await EquipmentAsync(items[index], $"equipment[{index}]", moduleId, run, token);
        }
    }

    private async Task<Guid?> ConnectionAsync(ImportConnection? input, Run run, CancellationToken token)
    {
        if (input?.Id is Guid existing)
        {
            if (await database.Set<ModbusConnection>().AnyAsync(item => item.Id == existing, token))
            {
                return existing;
            }

            run.Add("connection", "通訊連線不存在");
            return null;
        }

        Guid id = Guid.NewGuid();
        OperationResult result = await configuration.CreateConnectionAsync(new ModbusConfigurationService.ConnectionInput(
            id, "tcp", input?.Host, input?.Port, null, null, null, null, null, null, null), token);
        if (!Succeeded(result, run, "connection", "連線"))
        {
            return null;
        }

        run.Connections++;
        return id;
    }

    private async Task<Guid?> ModuleAsync(Guid connectionId, DeviceImportInput input, Run run, CancellationToken token)
    {
        // 既有模組保留原本的區塊大小
        if (input.Module?.Id is Guid existing)
        {
            if (await database.Set<ModbusDevice>()
                .AnyAsync(item => item.DeviceId == existing && item.ConnectionId == connectionId, token))
            {
                return existing;
            }

            run.Add("module", "通訊模組不存在或不屬於這條連線");
            return null;
        }

        Guid id = Guid.NewGuid();
        OperationResult result = await configuration.CreateModuleAsync(connectionId,
            new ModbusConfigurationService.ModuleInput(input.Module?.Name, input.Module?.UnitId, id, input.RegisterBlock,
                input.CoilBlock), token);
        if (!Succeeded(result, run, "module", "通訊模組"))
        {
            return null;
        }

        run.Modules++;
        return id;
    }

    private async Task EquipmentAsync(ImportEquipment item, string path, Guid? moduleId, Run run, CancellationToken token)
    {
        string label = $"「{item.Name?.Trim()}」";
        OperationResult created = await equipment.CreateAsync(
            new EquipmentService.Create(Guid.NewGuid(), item.Name, item.SubsystemId, item.PageId, item.Icon), token);
        if (!Succeeded(created, run, path, label))
        {
            return;
        }

        run.Equipment++;
        if (moduleId is not Guid module)
        {
            return;
        }

        EquipmentService.Summary summary = (EquipmentService.Summary)created.Data!;
        if (item.Points is not { Length: > 0 and <= MaxPoints } wanted)
        {
            run.Add($"{path}.points", $"{label}的點位須為 1–{MaxPoints} 個");
            return;
        }

        if (!Valid(wanted, path, label, run))
        {
            return;
        }

        Dictionary<(string Area, int Offset), Guid>? addresses = await AddressesAsync(module, item, path, run, token);
        if (addresses is null)
        {
            return;
        }

        PointInput[] inputs = [.. wanted.Select(point => point.Settings! with
        {
            Id = Guid.NewGuid(),
            AddressId = addresses[(point.Area!, point.Offset)]
        })];
        OperationResult published = await points.PublishAsync(summary.Id,
            new PublishInput(summary.Revision, null, [], inputs), token);
        if (!Succeeded(published, run, path, label, key => Describe(key, wanted)))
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
            new MeterInput(0, item.Meter.Kind, module, null, null, measured), token);
        Succeeded(saved, run, $"{path}.meter", label);
    }

    /// <summary>每個點位的區段與位址範圍；其餘欄位由點位發布檢查。</summary>
    private static bool Valid(ImportPoint[] wanted, string path, string label, Run run)
    {
        bool valid = true;
        for (int index = 0; index < wanted.Length; index++)
        {
            ImportPoint? point = wanted[index];
            if (point?.Settings?.Decode is null || !Areas.Contains(point.Area)
                || point.Offset < 0 || point.Offset + Words(point.Settings.Decode) > 65536)
            {
                run.Add($"{path}.points[{index}]",
                    $"{label}第 {index + 1} 個點位的區段或位址不正確（只支援 Modbus）");
                valid = false;
            }
        }

        return valid;
    }

    private static int Words(DecodeInput decode) => decode.Mode == "registers"
        && Enum.TryParse(decode.Format, ignoreCase: true, out RegisterFormat format)
        ? EquipmentPointPlanner.WordCount(format)
        : 1;

    /// <summary>在模組上補齊這台設備用到的位址（已有的沿用），回傳區段與位移對應的位址識別碼。</summary>
    private async Task<Dictionary<(string Area, int Offset), Guid>?> AddressesAsync(Guid moduleId, ImportEquipment item,
        string path, Run run, CancellationToken token)
    {
        Dictionary<(string Area, int Offset), string> notes = [];
        foreach (ImportPoint point in item.Points!)
        {
            string note = $"{item.Name?.Trim()} {point.Settings!.Name?.Trim()}";
            for (int word = 0; word < Words(point.Settings.Decode!); word++)
            {
                (string, int) key = (point.Area!, point.Offset + word);
                if (word == 0 || !notes.ContainsKey(key))
                {
                    notes[key] = word == 0 ? note[..Math.Min(note.Length, 200)] : "";
                }
            }
        }

        foreach (ModbusConfigurationService.RowInput[] rows in notes.Select(address => new ModbusConfigurationService.RowInput(
            ModbusConfigurationService.Format(address.Key.Area, address.Key.Offset), address.Value)).Chunk(MaxAddressBatch))
        {
            OperationResult added = await configuration.AddAddressesAsync(moduleId,
                new ModbusConfigurationService.AddressInput(null, null, null, rows), token);
            if (!Succeeded(added, run, $"{path}.points", $"「{item.Name?.Trim()}」的位址"))
            {
                return null;
            }
        }

        return (await (
            from point in database.Set<Point>().AsNoTracking()
            join address in database.Set<ModbusPoint>().AsNoTracking() on point.Id equals address.PointId
            where point.DeviceId == moduleId && !point.IsCalculated
            select address).ToListAsync(token))
            .ToDictionary(address => (address.Area, address.Address), address => address.PointId);
    }

    /// <summary>欄位路徑 points[i]… 換成「點位名稱（位址）」。</summary>
    private static string Describe(string key, ImportPoint[] wanted)
    {
        int open = key.IndexOf('['), close = key.IndexOf(']');
        if (!key.StartsWith("points[", StringComparison.Ordinal)
            || !int.TryParse(key.AsSpan(open + 1, close - open - 1), out int index) || index >= wanted.Length)
        {
            return "";
        }

        ImportPoint point = wanted[index];
        return $"的「{point.Settings!.Name?.Trim()}」（{ModbusConfigurationService.Format(point.Area!, point.Offset)}）";
    }

    /// <summary>服務回覆失敗時記下原因，並丟棄追蹤中的失敗內容，讓後續步驟可以繼續檢查。</summary>
    private bool Succeeded(OperationResult result, Run run, string path, string label,
        Func<string, string>? describe = null)
    {
        if (result.Status is OperationStatus.Completed or OperationStatus.Created)
        {
            return true;
        }

        database.ChangeTracker.Clear();
        switch (result.Data)
        {
            case ValidationFailure failure:
                foreach ((string key, string[] messages) in failure.ToDictionary())
                {
                    foreach (string message in messages)
                    {
                        run.Add(key.Length == 0 ? path : $"{path}.{key}", $"{label}{describe?.Invoke(key)}：{message}");
                    }
                }
                break;
            case ConflictInfo conflict:
                run.Add(path, $"{label}：{conflict.Message}");
                break;
            default:
                run.Add(path, $"{label}：內容不正確");
                break;
        }

        return false;
    }
}
