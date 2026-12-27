using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.EquipmentControl.Targets;
using Scada.Server.Modules.EquipmentControl.Writing;

namespace Scada.Server.Modules.EquipmentControl.Permissions;

/// <summary>手動控制的授權判斷：設備點位依所屬設備與動作，模擬點位依設定的手動動作。</summary>
internal sealed class ManualControlAuthorization(IConfiguration configuration)
{
    public Task<bool> AllowedManuallyAsync(RoleAccess access, Prepared item, CancellationToken token) =>
        item.Equipment is { } target
            ? CanOnDeviceAsync(access, item.Audit.Actor, target, item.Audit.Value, item.Audit.TargetKind == EquipmentControlService.ReleaseKind, token)
            : CanWriteManuallyAsync(access, item.Audit.Actor, item.Target, item.Audit.Value, token);

    public Task<bool> CanWriteManuallyAsync(RoleAccess access, string actor, Target target, double value,
        CancellationToken token)
    {
        IConfigurationSection settings = configuration.GetSection($"EquipmentControl:Points:{target.PointId}");
        string[] matches = settings.GetSection("ManualActions").GetChildren()
            .Where(action => double.TryParse(action.Value, System.Globalization.NumberStyles.Float,
                System.Globalization.CultureInfo.InvariantCulture, out double configured) && configured == value)
            .Select(action => action.Key).Take(2).ToArray();
        return access.CanControlPointAsync(actor, target.PointId, matches is [string action] ? ActionFor(action) : null, token);
    }

    /// <summary>授權用的控制動作：開關寫 1 為啟動、寫 0 為停止，其餘（數值、代碼對照）為調整設定值。</summary>
    private static string ActionFor(DeviceTarget target, double value) =>
        IsSwitch(target) ? value == 1 ? RoleActions.ControlStart : RoleActions.ControlStop : RoleActions.ControlSetpoint;

    private static bool IsSwitch(DeviceTarget target) =>
        target.Rule.Mode is PointDecodingMode.Direct or PointDecodingMode.RegisterBit && !target.HasStates;

    /// <summary>交還開關點位後設備可能啟動或停止，兩種權限都要有。</summary>
    public static async Task<bool> CanOnDeviceAsync(RoleAccess access, string actor, DeviceTarget target, double value,
        bool release, CancellationToken token)
    {
        if (!release || !IsSwitch(target))
        {
            return await access.CanOnEquipmentAsync(actor, target.EquipmentId, ActionFor(target, value), token);
        }

        return await access.CanOnEquipmentAsync(actor, target.EquipmentId, RoleActions.ControlStart, token)
            && await access.CanOnEquipmentAsync(actor, target.EquipmentId, RoleActions.ControlStop, token);
    }

    /// <summary>模擬點位的手動動作鍵：start、stop 為啟動、停止，其餘為調整設定值。</summary>
    private static string ActionFor(string manualAction) => manualAction switch
    {
        "start" => RoleActions.ControlStart,
        "stop" => RoleActions.ControlStop,
        _ => RoleActions.ControlSetpoint
    };
}
