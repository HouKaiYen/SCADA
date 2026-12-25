namespace Scada.Server.Modules.Accounts.Roles;

/// <summary>角色授權的動作代碼，與前端「帳號與權限」頁一致。</summary>
internal static class RoleActions
{
    public const string View = "view";
    public const string ScheduleTime = "scheduleTime";
    public const string ScheduleTargets = "scheduleTargets";
    public const string SchedulePublish = "schedulePublish";
    public const string ControlStart = "controlStart";
    public const string ControlStop = "controlStop";
    public const string ControlSetpoint = "controlSetpoint";
    public const string Configure = "configure";

    public const string AutomationSwitch = "automationSwitch";
    public const string LoadSheddingSwitch = "loadSheddingSwitch";

    /// <summary>每個子系統可授權的動作。</summary>
    public static readonly string[] Subsystem =
        [View, ScheduleTime, ScheduleTargets, SchedulePublish, ControlStart, ControlStop, ControlSetpoint, Configure];

    /// <summary>可對單一設備設定例外的動作：排程與手動控制。</summary>
    public static readonly string[] Device =
        [ScheduleTime, ScheduleTargets, SchedulePublish, ControlStart, ControlStop, ControlSetpoint];

    public static readonly string[] Switches = [AutomationSwitch, LoadSheddingSwitch];

    /// <summary>子系統授權：沒有查看就沒有其他權限；增刪排程設備與發布須先能調整排程時間。</summary>
    public static bool SubsystemConsistent(IReadOnlyCollection<string> actions) =>
        (actions.Count == 0 || actions.Contains(View)) && ScheduleConsistent(actions);

    /// <summary>設備例外：增刪排程設備與發布須先能調整排程時間（查看以所屬子系統為準）。</summary>
    public static bool ScheduleConsistent(IReadOnlyCollection<string> actions) =>
        !(actions.Contains(ScheduleTargets) || actions.Contains(SchedulePublish)) || actions.Contains(ScheduleTime);

    /// <summary>供資料表檢查條件使用的 SQL 清單，例如 'view', 'scheduleTime'。</summary>
    public static string SqlList(IEnumerable<string> values) => string.Join(", ", values.Select(value => $"'{value}'"));
}
