using Scada.Server.Database;

namespace Scada.Server.Modules.DataImport.DeviceImport;

/// <summary>一次匯入累積的問題與建立數量。</summary>
internal sealed class DeviceImportRun(ScadaDbContext database)
{
    public List<DeviceImportProblem> Problems { get; } = [];
    /// <summary>設備所在的通訊模組或 BACnet 設備。</summary>
    public Guid? ModuleId { get; set; }

    public int Connections { get; set; }
    public int Modules { get; set; }
    public int Equipment { get; set; }
    public int Points { get; set; }

    public void Add(string path, string message) => Problems.Add(new DeviceImportProblem(path, message));

    /// <summary>服務回覆失敗時記下原因，並丟棄追蹤中的失敗內容，讓後續步驟可以繼續檢查。</summary>
    public bool Succeeded(OperationResult result, string path, string label, Func<string, string>? describe = null)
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
                        Add(key.Length == 0 ? path : $"{path}.{key}", $"{label}{describe?.Invoke(key)}：{message}");
                    }
                }
                break;
            case ConflictInfo conflict:
                Add(path, $"{label}：{conflict.Message}");
                break;
            default:
                Add(path, $"{label}：內容不正確");
                break;
        }

        return false;
    }
}
