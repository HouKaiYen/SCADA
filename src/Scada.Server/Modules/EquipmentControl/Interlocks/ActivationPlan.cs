using Scada.Server.Modules.EquipmentControl.VirtualButtons;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>
/// 按下按鍵或套用群組的起因。User 為按下的人；Label 為控制紀錄的來源名稱開頭（排程或連動名稱）；
/// Actor 為控制紀錄的操作者代碼，省略時用觸發的連動規則。
/// </summary>
internal sealed record ActivationOrigin(EquipmentCommandSource Source, string? Actor = null, string? Label = null,
    string? User = null, Guid? ScheduleId = null);

/// <summary>排程按下按鍵與套用群組；只決定要送出的控制，由呼叫端送出。</summary>
internal interface IScheduledActivation
{
    Task<ActivationPlan> PressAsync(Guid buttonId, double? value, ActivationOrigin origin, CancellationToken token);

    Task<ActivationPlan> ApplyGroupAsync(Guid groupId, ActivationOrigin origin, CancellationToken token);
}

/// <summary>一次按下或套用要送出的控制、已知的失敗與觸發的連動。</summary>
internal sealed class ActivationPlan
{
    /// <summary>被按下的按鍵；找不到時為 null。</summary>
    public VirtualButton? Pressed { get; set; }
    /// <summary>這次按下或套用的控制紀錄。</summary>
    public Guid? RecordId { get; set; }
    public int Value { get; set; }
    public bool Paused { get; set; }
    public bool NoRules { get; set; }
    public List<string> Rules { get; } = [];
    public List<EquipmentControlRequest> Commands { get; } = [];
    public List<PressResultItem> Failures { get; } = [];

    public string Outcome => Paused ? "paused" : NoRules ? "noRules" : "executed";
}
