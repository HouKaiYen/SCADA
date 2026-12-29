namespace Scada.Server.Modules.EquipmentControl;

internal interface IEquipmentControl
{
    /// <summary>送出命令並等到有結果：被拒絕、寫入失敗，或寫入後的回饋確認。</summary>
    Task<EquipmentControlAudit> ExecuteAsync(EquipmentControlRequest request, CancellationToken cancellationToken);

    /// <summary>只依序受理，不等待寫入與回饋；結果留在控制紀錄。</summary>
    Task QueueAsync(EquipmentControlRequest request, CancellationToken cancellationToken);
}

/// <summary>
/// 對象種類：Control 為寫入設備，Arming 為點位警報開關（只更新 SCADA 保存的狀態，不寫通訊設備）。
/// Button、Group 只用於排程對象（按下虛擬按鍵、套用控制群組），不送入控制入口。
/// Release 是交還設備自動控制（BACnet 寫入 NULL），沒有值，只由人工下達。
/// </summary>
internal enum EquipmentControlKind
{
    Control,
    Arming,
    Button,
    Group,
    Release
}

/// <summary>命令來源。來源不決定先後：同一點位依受理順序執行，最後一次為準。</summary>
internal enum EquipmentCommandSource
{
    Interlock,
    Manual,
    Schedule,
    LoadShedding
}

/// <summary>控制命令；警報開關的 Value 為 1 開啟、0 關閉。Detail 為送出時機的補充，例如連動「成立時」。</summary>
internal sealed record EquipmentControlRequest(Guid PointId, double Value, string Actor, EquipmentCommandSource Source,
    EquipmentControlKind Kind = EquipmentControlKind.Control, string? SourceName = null, Guid? ScheduleId = null,
    string? Detail = null);
