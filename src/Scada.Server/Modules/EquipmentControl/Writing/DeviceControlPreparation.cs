using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.Permissions;
using Scada.Server.Modules.EquipmentControl.Targets;

namespace Scada.Server.Modules.EquipmentControl.Writing;

/// <summary>受理階段檢查設備點位的控制，產生待寫入的命令。</summary>
internal static class DeviceControlPreparation
{
    /// <summary>
    /// 檢查設備點位的控制並反推寫入內容；不可控制、值無法寫入（超出範圍、不在代碼對照內、按鈕只能送出開）
    /// 或沒有授權時為 null。交還沒有值，不檢查值的內容。
    /// </summary>
    public static async Task<Prepared?> PrepareDeviceAsync(ScadaDbContext database, RoleAccess access, DeviceTarget target,
        EquipmentControlAudit audit, EquipmentControlRequest request, CancellationToken token)
    {
        bool release = request.Kind == EquipmentControlKind.Release;
        if (!Enum.IsDefined(request.Source)
            || (!release && (!double.IsFinite(request.Value) || (target.Pulse && request.Value != 1))))
        {
            return null;
        }

        ModbusWrite? modbusWrite = null;
        BacnetWrite? bacnetWrite = null;
        if (target is ModbusTarget register)
        {
            modbusWrite = await ModbusControlWriter.EncodeModbusAsync(database, register, request.Value, token);
        }
        else if (target is BacnetTarget item)
        {
            bacnetWrite = BacnetControlWriter.EncodeBacnet(item, release, request.Value);
        }

        if (modbusWrite is null && bacnetWrite is null)
        {
            return null;
        }

        if (request.Source == EquipmentCommandSource.Manual
            && !await ManualControlAuthorization.CanOnDeviceAsync(access, request.Actor, target, request.Value, release, token))
        {
            audit.Reason = ControlReasons.Forbidden;
            return null;
        }

        if (!release && await database.Set<EquipmentLighting>().AsNoTracking().AnyAsync(row => row.EquipmentId == target.EquipmentId
            && row.ColorTempPointId == request.PointId && row.ColorTempMode == "stepless"
            && (request.Value < row.ColorTempMin || request.Value > row.ColorTempMax), token))
        {
            audit.Reason = ControlReasons.OutOfRange;
            return null;
        }

        return new Prepared(audit, request.Source, new Target(request.PointId, target.EquipmentId, ""), "", target.Timeout,
            modbusWrite, bacnetWrite);
    }
}
