using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.VirtualButtons;

/// <summary>一台設備的結果；失效的群組成員沒有點位識別碼。</summary>
internal sealed record PressResultItem(Guid? PointId, string Device, string Target, bool Ok, string? Reason);

/// <summary>Outcome 為 executed、noRules（沒有已啟用的連動使用這顆按鍵）或 paused（連動全部暫停）。</summary>
internal sealed record PressView(Guid Id, Guid ButtonId, string Name, string Kind, int Value, string Outcome,
    IReadOnlyList<string> Rules, IReadOnlyList<PressResultItem> Results);

/// <summary>使用者按下按鍵：由連動背景工作決定要做什麼，送出控制並彙整逐台結果。</summary>
internal sealed class VirtualButtonPresses(ScadaDbContext database, EquipmentInterlockWorker automation,
    IEquipmentControl control)
{
    public async Task<OperationResult> PressAsync(Guid buttonId, int? value, string user, CancellationToken token)
    {
        ActivationPlan plan = await automation.PressAsync(buttonId, value,
            new(EquipmentCommandSource.Interlock, User: user), token);
        if (plan.Pressed is not { } button)
        {
            return OperationResult.Missing;
        }

        Guid[] points = [.. plan.Commands.Select(command => command.PointId).Distinct()];
        Dictionary<Guid, string> names = await database.Set<Point>().AsNoTracking().Where(point => points.Contains(point.Id))
            .ToDictionaryAsync(point => point.Id, point => point.Name, token);
        Dictionary<Guid, string> devices = await (
            from setting in database.Set<EquipmentPoint>().AsNoTracking()
            join equipment in database.Set<EquipmentItem>().AsNoTracking() on setting.EquipmentId equals equipment.Id
            where points.Contains(setting.PointId)
            select new { setting.PointId, equipment.Name }).ToDictionaryAsync(row => row.PointId, row => row.Name, token);
        // 按下已受理：畫面離開也要把指令送完
        PressResultItem[] sent = await Task.WhenAll(plan.Commands.Select(async command =>
        {
            string point = names.GetValueOrDefault(command.PointId, "");
            string device = devices.GetValueOrDefault(command.PointId, point);
            EquipmentControlAudit audit = await control.ExecuteAsync(command, CancellationToken.None);
            bool ok = audit.Outcome == "written" && audit.Reason is null;
            return new PressResultItem(command.PointId, device, point, ok, ok ? null : ReasonText(audit.Reason));
        }));
        return OperationResult.Created(new PressView(plan.RecordId!.Value, buttonId, button.Name, button.Kind, plan.Value,
            plan.Outcome, plan.Rules, [.. plan.Failures, .. sent]));
    }

    private static string ReasonText(string? reason) => reason switch
    {
        ControlReasons.WriteFailed => "寫入失敗",
        ControlReasons.TimedOut => "回饋逾時",
        ControlReasons.InvalidTarget => "對象或值無效",
        ControlReasons.Forbidden => "權限不足",
        ControlReasons.TrialEnded => "試用已結束",
        _ => "未完成"
    };
}
