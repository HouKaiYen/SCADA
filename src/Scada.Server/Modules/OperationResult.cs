namespace Scada.Server.Modules;

internal readonly record struct OperationResult(OperationStatus Status, object? Data = null)
{
    public static OperationResult Completed(object data) => new(OperationStatus.Completed, data);
    public static OperationResult Created(object data) => new(OperationStatus.Created, data);
    public static OperationResult Invalid => new(OperationStatus.Invalid);
    public static OperationResult Rejected(ValidationFailure failure) => new(OperationStatus.Invalid, failure);
    public static OperationResult Missing => new(OperationStatus.Missing);

    /// <summary>修訂號不符：資料已被其他人更新。</summary>
    public static OperationResult Conflict =>
        ConflictBecause("revisionConflict", "資料已被其他人更新，請重新讀取後再修改。");

    public static OperationResult ConflictBecause(string code, string message, object? users = null, object? equipment = null,
        object? layouts = null) =>
        new(OperationStatus.Conflict, new ConflictInfo(code, message, users, equipment, layouts));

    public static OperationResult Applied => new(OperationStatus.Applied);
}

internal enum OperationStatus
{
    Completed,
    Created,
    Invalid,
    Missing,
    Conflict,
    Applied
}

/// <summary>衝突原因：code 供程式判讀，Message 可直接顯示；Users 列出使用中的項目（例如使用該頁面的子系統）。</summary>
internal sealed record ConflictInfo(string Code, string Message, object? Users = null, object? Equipment = null,
    object? Layouts = null);

/// <summary>
/// 驗證失敗內容：欄位路徑（請求 JSON 的 camelCase 名稱與陣列索引，例如 pages[2].name；整體錯誤用空字串）
/// 對應可直接顯示的繁體中文訊息。Details 為供程式判讀的原因清單，可省略。
/// </summary>
internal sealed class ValidationFailure
{
    private readonly Dictionary<string, List<string>> errors = [];

    public object? Details { get; set; }
    public bool HasErrors => errors.Count > 0;

    public void Add(string path, string message)
    {
        if (!errors.TryGetValue(path, out List<string>? messages))
        {
            errors[path] = messages = [];
        }
        if (!messages.Contains(message))
        {
            messages.Add(message);
        }
    }

    public Dictionary<string, string[]> ToDictionary() =>
        errors.ToDictionary(entry => entry.Key, entry => entry.Value.ToArray());
}
