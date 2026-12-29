using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.EquipmentControl.VirtualButtons;

internal sealed record ButtonPlacement(string? Scope, Guid? PageId = null);

internal sealed record VirtualButtonInput(int Revision, string? Name, string? Kind, string? SubsystemId, ButtonPlacement? Placement);

/// <summary>State 為開關型目前的狀態（0 關、1 開），按鈕型固定 0。</summary>
internal sealed record VirtualButtonView(Guid Id, int Revision, string Name, string Kind, string SubsystemId,
    ButtonPlacement Placement, int State, bool CanPress);

/// <summary>一台設備的結果；失效的群組成員沒有點位識別碼。</summary>
internal sealed record PressResultItem(Guid? PointId, string Device, string Target, bool Ok, string? Reason);

/// <summary>Outcome 為 executed、noRules（沒有已啟用的連動使用這顆按鍵）或 paused（連動全部暫停）。</summary>
internal sealed record PressView(Guid Id, Guid ButtonId, string Name, string Kind, int Value, string Outcome,
    IReadOnlyList<string> Rules, IReadOnlyList<PressResultItem> Results);

/// <summary>虛擬按鍵的建立、清單、刪除與按下；管理權限由入口檢查，按下權限依所屬子系統的控制權。</summary>
internal sealed class VirtualButtonService(ScadaDbContext database, RoleAccess access, AccountSessions sessions,
    IConfiguration configuration, EquipmentInterlockWorker automation, IEquipmentControl control)
{
    private const int MaxName = 40;

    public async Task<IReadOnlyList<VirtualButtonView>> ListAsync(ClaimsPrincipal principal, string[]? visibleSubsystems,
        CancellationToken token)
    {
        List<VirtualButton> buttons = await database.Set<VirtualButton>().AsNoTracking()
            .Where(button => visibleSubsystems == null || visibleSubsystems.Contains(button.SubsystemId))
            .OrderBy(button => button.Name).ThenBy(button => button.Id).ToListAsync(token);
        return await ViewsAsync(principal, buttons, token);
    }

    public async Task<OperationResult> GetAsync(Guid id, ClaimsPrincipal principal, string[]? visibleSubsystems,
        CancellationToken token)
    {
        VirtualButton? button = await database.Set<VirtualButton>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == id, token);
        return button is null || visibleSubsystems?.Contains(button.SubsystemId) == false
            ? OperationResult.Missing
            : OperationResult.Completed((await ViewsAsync(principal, [button], token))[0]);
    }

    /// <summary>
    /// 有所屬子系統的啟動或停止控制權才能按；登入到期（僅供查看）的工作階段不能按。
    /// </summary>
    public async Task<bool> CanPressAsync(ClaimsPrincipal principal, string subsystemId, CancellationToken token) =>
        sessions.IsActive(principal)
        && (await access.CanOnSubsystemAsync(principal, subsystemId, RoleActions.ControlStart, token)
            || await access.CanOnSubsystemAsync(principal, subsystemId, RoleActions.ControlStop, token));

    public Task<string?> SubsystemOfAsync(Guid id, CancellationToken token) =>
        database.Set<VirtualButton>().Where(button => button.Id == id).Select(button => (string?)button.SubsystemId)
            .SingleOrDefaultAsync(token);

    public async Task<OperationResult> SaveAsync(Guid id, VirtualButtonInput input, ClaimsPrincipal principal,
        CancellationToken token)
    {
        string name = input.Name?.Trim() ?? "";
        ValidationFailure failure = new();
        if (id == Guid.Empty || input.Revision < 0)
        {
            failure.Add("", "識別碼或修訂號不正確");
        }

        if (name.Length is 0 or > MaxName)
        {
            failure.Add("name", $"名稱必填且不超過 {MaxName} 字");
        }

        if (input.Kind is not (VirtualButtonKinds.Button or VirtualButtonKinds.Switch))
        {
            failure.Add("kind", "類型須為按鈕或開關");
        }

        string subsystem = input.SubsystemId ?? "";
        if (!await database.Set<SiteSubsystem>().AnyAsync(item => item.Id == subsystem && item.Enabled, token))
        {
            failure.Add("subsystemId", "子系統不存在或未啟用");
        }

        Guid? page = input.Placement?.Scope == VirtualButtonKinds.PageScope ? input.Placement.PageId : null;
        if (input.Placement?.Scope == VirtualButtonKinds.PageScope)
        {
            if (!await database.Set<SiteSubsystemPage>().AnyAsync(link => link.SubsystemId == subsystem && link.PageId == page, token))
            {
                failure.Add("placement.pageId", "子系統沒有這一頁");
            }
        }
        else if (input.Placement?.Scope != VirtualButtonKinds.SubsystemScope)
        {
            failure.Add("placement.scope", "顯示位置須為某一頁或子系統所有頁面");
        }

        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        VirtualButton? button = await database.Set<VirtualButton>().FindAsync([id], token);
        if ((button?.Revision ?? 0) != input.Revision)
        {
            return OperationResult.Conflict;
        }

        if (await database.Set<VirtualButton>().AnyAsync(item => item.Id != id && item.SubsystemId == subsystem
            && item.Name == name, token))
        {
            return NameTaken;
        }

        // 清除開關狀態與按鍵的修改一起生效；儲存失敗時保留原本的狀態
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        if (button is null)
        {
            button = new VirtualButton
            {
                Id = id,
                Name = name,
                Kind = input.Kind!,
                SubsystemId = subsystem,
                Scope = input.Placement!.Scope!,
                PageId = page,
                Revision = 1
            };
            database.Add(button);
        }
        else
        {
            // 改了類型，原本的開關狀態不再有意義
            if (button.Kind != input.Kind)
            {
                await database.Set<VirtualButtonState>().Where(state => state.ButtonId == id).ExecuteDeleteAsync(token);
            }

            button.Revision++;
            button.Name = name;
            button.Kind = input.Kind!;
            button.SubsystemId = subsystem;
            button.Scope = input.Placement!.Scope!;
            button.PageId = page;
        }

        try
        {
            await database.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
        }
        catch (DbUpdateException error) when (error is DbUpdateConcurrencyException)
        {
            return OperationResult.Conflict;
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: "ux_virtual_buttons_name"
        })
        {
            return NameTaken;
        }

        return OperationResult.Completed((await ViewsAsync(principal, [button], token))[0]);
    }

    public async Task<OperationResult> DeleteAsync(Guid id, int revision, CancellationToken token)
    {
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        VirtualButton? button = await database.Set<VirtualButton>().FindAsync([id], token);
        if (button is null)
        {
            return OperationResult.Missing;
        }

        if (button.Revision != revision)
        {
            return OperationResult.Conflict;
        }

        VirtualTargetUser[] users = await VirtualTargetUsage.LockAndReadAsync(database, configuration,
            VirtualTargets.ButtonKind, id, token);
        if (users.Length > 0)
        {
            return OperationResult.ConflictBecause("inUse", "按鍵正在被連動或排程使用，請先移除引用。", users);
        }

        database.Remove(button);
        await database.SaveChangesAsync(token);
        await transaction.CommitAsync(token);
        return OperationResult.Applied;
    }

    private static OperationResult NameTaken => OperationResult.ConflictBecause("nameTaken", "同一子系統已有同名按鍵。");

    private async Task<VirtualButtonView[]> ViewsAsync(ClaimsPrincipal principal, List<VirtualButton> buttons,
        CancellationToken token)
    {
        Guid[] ids = [.. buttons.Select(button => button.Id)];
        HashSet<Guid> on = [.. await database.Set<VirtualButtonState>().AsNoTracking()
            .Where(state => ids.Contains(state.ButtonId) && state.On).Select(state => state.ButtonId).ToListAsync(token)];
        Dictionary<string, bool> allowed = [];
        foreach (string subsystem in buttons.Select(button => button.SubsystemId).Distinct())
        {
            allowed[subsystem] = await CanPressAsync(principal, subsystem, token);
        }

        return [.. buttons.Select(button => new VirtualButtonView(button.Id, button.Revision, button.Name, button.Kind,
            button.SubsystemId, new(button.Scope, button.PageId), on.Contains(button.Id) ? 1 : 0, allowed[button.SubsystemId]))];
    }

    /// <summary>使用者按下按鍵：由連動背景工作決定要做什麼，送出控制並彙整逐台結果。</summary>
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
