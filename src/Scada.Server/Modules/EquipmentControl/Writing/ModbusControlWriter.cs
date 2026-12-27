using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.EquipmentControl.Targets;
using Scada.Server.Modules.EquipmentControl.ValueEncoding;

namespace Scada.Server.Modules.EquipmentControl.Writing;

/// <summary>Modbus 設備點位的寫入內容與寫入。</summary>
internal sealed class ModbusControlWriter(ModbusDriver modbus, FeedbackConfirmation confirmation, TimeProvider clock)
{
    public static async Task<ModbusWrite?> EncodeModbusAsync(ScadaDbContext database, ModbusTarget target, double value,
        CancellationToken token)
    {
        Guid[] scaleIds = [.. target.Rule.SourceIds().Except(target.Rule.Sources)];
        Dictionary<Guid, double> scales = [];
        foreach (Guid id in scaleIds)
        {
            PointSample? latest = await database.Set<PointSample>().AsNoTracking().Where(sample => sample.PointId == id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefaultAsync(token);
            if (latest is { Quality: "good", Value: double scale })
            {
                scales[id] = scale;
            }
        }

        return ControlEncoder.Encode(target.Rule, value, scales) is ControlPlan plan && IsWritableArea(plan, target.Start.Area)
            ? new ModbusWrite(target, plan) : null;
    }

    private static bool IsWritableArea(ControlPlan plan, string area) => plan.Kind == ControlWriteKind.Coil
        ? area == "coil" : area == "holdingRegister";

    /// <summary>寫入 Modbus 後，以實際值點位（預設為點位本身）的解碼讀值確認；逾時未達成為 timedOut。</summary>
    public async Task WriteModbusAsync(ScadaDbContext database, Prepared item, CancellationToken token)
    {
        ModbusWrite write = item.Modbus!;
        ModbusTarget target = write.Target;
        try
        {
            switch (write.Plan.Kind)
            {
                case ControlWriteKind.Coil:
                    await modbus.WriteAsync(target.Connection, target.Module, target.Start, write.Plan.Words[0], token);
                    break;
                case ControlWriteKind.Registers:
                    await modbus.WriteRegistersAsync(target.Connection, target.Module, target.Start.Address, write.Plan.Words, token);
                    break;
                default:
                    await modbus.WriteMaskedRegisterAsync(target.Connection, target.Module, target.Start.Address,
                        write.Plan.Mask, write.Plan.Words[0], token);
                    break;
            }
        }
        catch (Exception error) when (error is IOException or TimeoutException or System.Net.Sockets.SocketException
            or NModbus.SlaveException)
        {
            item.Audit.Outcome = "failed";
            item.Audit.Reason = ControlReasons.WriteFailed;
            return;
        }

        item.Audit.ExecutedAt = clock.GetUtcNow();
        item.Audit.Outcome = "written";
        await database.SaveChangesAsync(token);
        await confirmation.ConfirmAsync(database, item.Audit, target, token);
    }
}
