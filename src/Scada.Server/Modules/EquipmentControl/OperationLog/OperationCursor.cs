namespace Scada.Server.Modules.EquipmentControl.OperationLog;

/// <summary>分頁位置：上一頁最後一筆的時間與識別碼。</summary>
internal sealed record OperationCursor(DateTimeOffset At, Guid Id)
{
    public override string ToString() => $"{At.UtcTicks}_{Id:N}";

    public static OperationCursor? Parse(string value)
    {
        string[] parts = value.Split('_');
        return parts.Length == 2 && long.TryParse(parts[0], out long ticks) && ticks >= 0
            && ticks <= DateTimeOffset.MaxValue.UtcTicks && Guid.TryParseExact(parts[1], "N", out Guid id)
                ? new(new DateTimeOffset(ticks, TimeSpan.Zero), id) : null;
    }

    /// <summary>排序在本位置之後（較舊）；同時間依識別碼由大到小，與資料庫 uuid 排序一致。</summary>
    public bool Precedes(DateTimeOffset at, Guid id) =>
        at < At || (at == At && string.CompareOrdinal(id.ToString("N"), Id.ToString("N")) < 0);
}
