using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Modbus;

namespace Scada.Server.Modules.Acquisition.Status;

/// <summary>通訊連線與模組的啟用狀態。停用後採集不再讀取該範圍。</summary>
internal sealed class CommunicationStatusService(ScadaDbContext database)
{
    internal sealed record EnabledView(Guid Id, bool Enabled);

    public async Task<OperationResult> SetConnectionEnabledAsync(Guid id, bool enabled, CancellationToken token)
    {
        ModbusConnection? connection = await database.Set<ModbusConnection>().SingleOrDefaultAsync(item => item.Id == id, token);
        if (connection is null)
        {
            return OperationResult.Missing;
        }

        database.Entry(connection).CurrentValues.SetValues(connection with { Enabled = enabled });
        await database.SaveChangesAsync(token);
        return OperationResult.Completed(new EnabledView(id, enabled));
    }

    public async Task<OperationResult> SetModuleEnabledAsync(Guid id, bool enabled, CancellationToken token)
    {
        ModbusDevice? module = await database.Set<ModbusDevice>().SingleOrDefaultAsync(item => item.DeviceId == id, token);
        if (module is null)
        {
            return OperationResult.Missing;
        }

        database.Entry(module).CurrentValues.SetValues(module with { Enabled = enabled });
        await database.SaveChangesAsync(token);
        return OperationResult.Completed(new EnabledView(id, enabled));
    }
}
