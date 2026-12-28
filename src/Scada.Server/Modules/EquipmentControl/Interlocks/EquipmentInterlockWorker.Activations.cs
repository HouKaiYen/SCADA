using Scada.Server.Modules.Alarms;
using Scada.Server.Hosting;
using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>
/// 按下虛擬按鍵與套用控制群組。與背景判斷共用同一組執行狀態與鎖，邊緣觸發與震盪保護因此一致。
/// </summary>
internal sealed partial class EquipmentInterlockWorker : IScheduledActivation
{
    /// <summary>按鍵的動作再按其他按鍵，最多連鎖幾層。</summary>
    private const int MaxChainDepth = 3;

    /// <summary>決定按下按鍵要送出的控制；由呼叫端送出。</summary>
    public async Task<ActivationPlan> PressAsync(Guid buttonId, double? value, ActivationOrigin origin, CancellationToken token)
    {
        ActivationPlan plan = new();
        await RunAsync(context => PressCoreAsync(context, buttonId, value, origin, 0, plan), token);
        return plan;
    }

    /// <summary>決定套用群組要送出的控制；由呼叫端送出。</summary>
    public async Task<ActivationPlan> ApplyGroupAsync(Guid groupId, ActivationOrigin origin, CancellationToken token)
    {
        ActivationPlan plan = new();
        await RunAsync(context => ApplyCoreAsync(context, groupId, origin, origin.Actor!, plan), token);
        return plan;
    }

    private sealed record Context(ScadaDbContext Database, IAutomationAlarms Alarms, CancellationToken Token);

    private async Task RunAsync(Func<Context, Task> work, CancellationToken token)
    {
        await gate.WaitAsync(token);
        try
        {
            await using AsyncServiceScope scope = scopes.CreateAsyncScope();
            await work(new(scope.ServiceProvider.GetRequiredService<ScadaDbContext>(),
                scope.ServiceProvider.GetRequiredService<IAutomationAlarms>(), token));
        }
        finally
        {
            gate.Release();
        }
    }

    /// <summary>連動動作指向按鍵或群組時展開成實際控制。</summary>
    private async Task ExpandAsync(Context context, EquipmentInterlockRule rule, RuleDispatch dispatch,
        ActivationOrigin origin, int depth, ActivationPlan plan)
    {
        string actor = origin.Actor ?? rule.Id.ToString();
        ActivationOrigin from = origin with { Actor = actor, Label = origin.Label ?? rule.Name };
        if (VirtualTargets.TryButton(dispatch.PointId, out Guid button))
        {
            if (depth < MaxChainDepth)
            {
                await PressCoreAsync(context, button, dispatch.Value, from, depth + 1, plan);
            }
            else
            {
                string? name = await context.Database.Set<VirtualButton>().Where(item => item.Id == button)
                    .Select(item => item.Name).SingleOrDefaultAsync(context.Token);
                plan.Failures.Add(new(null, name ?? "虛擬按鍵", "", false, "按鍵不存在或連鎖太深"));
            }
        }
        else if (VirtualTargets.TryGroup(dispatch.PointId, out Guid group))
        {
            if (dispatch.Value == 1)
            {
                await ApplyCoreAsync(context, group, from, actor, plan);
            }
        }
        else
        {
            plan.Commands.Add(new(Guid.Parse(dispatch.PointId), dispatch.Value, actor, from.Source,
                dispatch.Arming ? EquipmentControlKind.Arming : EquipmentControlKind.Control, from.Label, from.ScheduleId,
                dispatch.OnTrue ? "成立時" : "解除時"));
        }
    }

    private async Task PressCoreAsync(Context context, Guid buttonId, double? value, ActivationOrigin origin, int depth,
        ActivationPlan plan)
    {
        (ScadaDbContext database, IAutomationAlarms alarms, CancellationToken token) = context;
        VirtualButton? button = await database.Set<VirtualButton>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == buttonId, token);
        if (button is null)
        {
            if (depth > 0)
            {
                plan.Failures.Add(new(null, "虛擬按鍵", "", false, "按鍵不存在或連鎖太深"));
            }

            return;
        }

        bool toggle = button.Kind == VirtualButtonKinds.Switch;
        VirtualButtonState? state = toggle
            ? await database.Set<VirtualButtonState>().SingleOrDefaultAsync(item => item.ButtonId == buttonId, token)
            : null;
        double before = state?.On == true ? 1 : 0;
        double after = value ?? (toggle ? 1 - before : 1);
        bool root = depth == 0;
        if (root)
        {
            plan.Pressed = button;
            plan.Value = (int)(toggle ? after : 1);
        }

        // 按鈕只有「按下」
        if (!toggle && after != 1)
        {
            return;
        }

        // 連鎖內層沿用最外層的來源名稱
        string label = root
            ? (origin.Label is null ? "" : origin.Label + "／") + $"虛擬按鍵「{button.Name}」"
                + (origin.User is null ? "" : $"（{origin.User}）")
            : origin.Label!;
        ActivationOrigin from = origin with { Label = label };
        bool paused = await database.Set<AutomationSetting>().AnyAsync(item => item.Paused, token);
        List<EquipmentInterlockRule> active = [];
        List<EquipmentInterlockRule> used = [];
        if (!paused)
        {
            active = await database.Set<EquipmentInterlockRule>().AsNoTracking()
                .Where(rule => rule.Enabled && rule.DefinitionJson != null).OrderBy(rule => rule.Id).ToListAsync(token);
            Track(active);
            string target = VirtualTargets.Button(buttonId);
            used = [.. active.Where(rule => running.TryGetValue(rule.Id, out Running? entry)
                && entry.Graph.Nodes.Any(node => node.Config is PointNode point && point.PointId == target))];
        }

        // 開關狀態在此只登記變更，由下面寫控制紀錄時同一次存檔，兩者一起成立或一起失敗
        if (toggle && !paused)
        {
            SwitchWithoutSaving(database, state, buttonId, after == 1, origin.User ?? label);
        }

        Guid record = await RecordAsync(context, buttonId, VirtualTargets.ButtonKind, toggle ? after : 1, from,
            root && origin.User is not null, paused ? ControlReasons.Paused : used.Count == 0 ? ControlReasons.NoRules : null,
            null);
        if (root)
        {
            plan.RecordId = record;
            plan.Paused = paused;
            plan.NoRules = !paused && used.Count == 0;
            plan.Rules.AddRange(used.Select(rule => rule.Name));
        }

        if (paused || used.Count == 0)
        {
            return;
        }

        List<(EquipmentInterlockRule Rule, RuleDispatch Dispatch)> fired =
            await JudgePressAsync(context, used, button, before, after, plan);
        foreach ((EquipmentInterlockRule rule, RuleDispatch dispatch) in fired)
        {
            // 由連動身分執行；排程按下時沿用排程來源
            await ExpandAsync(context, rule, dispatch, from, depth, plan);
        }
    }

    /// <summary>切換開關狀態但不存檔，呼叫端須在同一次存檔中寫入控制紀錄。</summary>
    private void SwitchWithoutSaving(ScadaDbContext database, VirtualButtonState? state, Guid buttonId, bool on,
        string changedBy)
    {
        if (state is null)
        {
            database.Add(state = new VirtualButtonState { ButtonId = buttonId, ChangedBy = "" });
        }

        state.On = on;
        state.ChangedBy = changedBy;
        state.ChangedAt = clock.GetUtcNow();
    }

    /// <summary>以這次按下判斷使用此按鍵的規則，回傳要展開的動作；無法執行的原因記入 <paramref name="plan"/>。</summary>
    private async Task<List<(EquipmentInterlockRule Rule, RuleDispatch Dispatch)>> JudgePressAsync(Context context,
        List<EquipmentInterlockRule> used, VirtualButton button, double before, double after, ActivationPlan plan)
    {
        (ScadaDbContext database, _, CancellationToken token) = context;
        RuleSnapshot snapshot = await RuleSnapshot.ReadAsync(database, readings, [.. used.Select(rule => running[rule.Id].Graph)], token);
        DateTimeOffset now = TimeZoneInfo.ConvertTime(clock.GetUtcNow(), SiteTimeZone.From(configuration));
        string pressed = VirtualTargets.Button(button.Id);
        bool toggle = button.Kind == VirtualButtonKinds.Switch;
        List<(EquipmentInterlockRule Rule, RuleDispatch Dispatch)> fired = [];
        foreach (EquipmentInterlockRule rule in used)
        {
            Running entry = running[rule.Id];
            if (!snapshot.Refers(entry.Graph))
            {
                plan.Failures.Add(new(null, rule.Name, "", false, "對象無效"));
                continue;
            }

            RuleStep Step(double level) => entry.Runtime.Step(new RuleInputs(
                id => id == pressed ? level : snapshot.Point(id), snapshot.Alarm, now));

            // 先以按下前的狀態判斷一次，讓這次按下成為一次變化
            RuleStep baseline = Step(toggle ? before : 0);
            await ApplyNoticesAsync(context, rule, entry, baseline.Notices);
            fired.AddRange(baseline.Dispatches.Select(item => (rule, item)));
            RuleStep step = Step(after);
            // 按鈕只送出「成立時」動作，不等待放開
            RuleDispatch[] dispatches = [.. step.Dispatches.Where(item => toggle || item.OnTrue)];
            if (dispatches.Length > 0 || step.Notices.Count > 0)
            {
                if (await TriggerAsync(context, rule, entry))
                {
                    await ApplyNoticesAsync(context, rule, entry, step.Notices);
                    fired.AddRange(dispatches.Select(item => (rule, item)));
                }
                else
                {
                    plan.Failures.Add(new(null, rule.Name, "", false, "連動未執行（已停用、改版或震盪暫停）"));
                }
            }
            else if (Describe(entry.Graph, step, snapshot).Reason is string reason)
            {
                plan.Failures.Add(new(null, rule.Name, "", false, reason));
            }

            if (!toggle)
            {
                // 放開：只復歸警報，不送出解除動作
                await ApplyNoticesAsync(context, rule, entry, Step(0).Notices);
            }
        }

        return fired;
    }

    private async Task ApplyCoreAsync(Context context, Guid groupId, ActivationOrigin origin, string actor,
        ActivationPlan plan)
    {
        (ScadaDbContext database, _, CancellationToken token) = context;
        ControlGroup? group = await database.Set<ControlGroup>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == groupId, token);
        if (group is null)
        {
            plan.Failures.Add(new(null, "控制群組", "", false, "群組已刪除"));
            return;
        }

        List<ControlGroupMember> members = await database.Set<ControlGroupMember>().AsNoTracking()
            .Where(member => member.GroupId == groupId).OrderBy(member => member.Position).ToListAsync(token);
        Dictionary<Guid, GroupTarget> targets = await GroupTargetReader.ReadAsync(database, configuration,
            [.. members.Select(member => member.PointId).OfType<Guid>()], token);
        string label = (origin.Label is null ? "" : origin.Label + "／") + $"群組「{group.Name}」";
        List<string> skipped = [];
        foreach (ControlGroupMember member in members)
        {
            GroupTarget? target = member.PointId is Guid point ? targets.GetValueOrDefault(point) : null;
            if (target?.ToRaw(member.Value) is double raw)
            {
                plan.Commands.Add(new(member.PointId!.Value, raw, actor, origin.Source, EquipmentControlKind.Control, label,
                    origin.ScheduleId));
                continue;
            }

            string reason = member.PointId is null ? "成員失效：點位已刪除"
                : target is null ? "成員失效：點位已不可控制" : "成員失效：值不符合目前的點位設定";
            plan.Failures.Add(new(member.PointId, member.EquipmentName, member.PointName, false, reason));
            skipped.Add($"{member.EquipmentName}－{member.PointName}");
        }

        plan.RecordId ??= await RecordAsync(context, groupId, VirtualTargets.GroupKind, 1, origin with { Actor = actor, Label = label },
            false, null, skipped.Count == 0 ? null : "略過失效成員：" + string.Join('、', skipped));
    }

    /// <summary>
    /// 寫入按下按鍵或套用群組本身的控制紀錄（對象識別碼放在點位欄）。使用者直接按下記為手動並記按的人。
    /// </summary>
    private async Task<Guid> RecordAsync(Context context, Guid targetId, string kind, double value, ActivationOrigin origin,
        bool byUser, string? skipped, string? detail)
    {
        string source = (byUser ? EquipmentCommandSource.Manual : origin.Source).ToString();
        string actor = byUser ? origin.User! : origin.Actor ?? origin.User!;
        EquipmentControlAudit audit = new(Guid.NewGuid(), targetId, actor, source, value, clock.GetUtcNow())
        {
            TargetKind = kind,
            SourceName = byUser ? origin.User : origin.Label,
            ScheduleId = origin.ScheduleId,
            Outcome = skipped is null ? "written" : "skipped",
            Reason = skipped,
            Detail = detail
        };
        context.Database.Add(audit);
        await context.Database.SaveChangesAsync(context.Token);
        return audit.Id;
    }
}
