using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Communication;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.CommunicationStatus;

/// <summary>通訊連線、模組與 BACnet 設備的狀態與啟用開關。停用後採集不再讀取該範圍。</summary>
internal sealed class CommunicationStatusService(ScadaDbContext database, CommunicationHealth health)
{
    private const string Normal = "normal";
    private const string Abnormal = "abnormal";
    private const string Disabled = "disabled";
    private const string Unknown = "unknown";

    internal sealed record ModuleStatus(Guid Id, string Name, int UnitId, bool Enabled, string State,
        CommunicationReason? Reason, DateTime? Since, DateTime? LastSuccessAt);

    internal sealed record ConnectionStatus(Guid Id, string Transport, string? Host, int? Port, string? SerialPort,
        bool Enabled, string State, CommunicationReason? Reason, DateTime? Since, DateTime? LastSuccessAt,
        int AbnormalModules, IReadOnlyList<ModuleStatus> Modules);

    internal sealed record BacnetStatus(Guid Id, string Name, string Host, int Port, bool Enabled, string State,
        CommunicationReason? Reason, DateTime? Since, DateTime? LastSuccessAt);

    internal sealed record StatusList(IReadOnlyList<ConnectionStatus> Connections, IReadOnlyList<BacnetStatus> BacnetDevices);

    public async Task<OperationResult> ListAsync(CancellationToken token) =>
        OperationResult.Completed(new StatusList(await ReadAsync(token), await ReadBacnetAsync(token)));

    public async Task<OperationResult> SetConnectionEnabledAsync(Guid id, bool enabled, CancellationToken token)
    {
        ModbusConnection? connection = await database.Set<ModbusConnection>().SingleOrDefaultAsync(item => item.Id == id, token);
        if (connection is null)
        {
            return OperationResult.Missing;
        }

        database.Entry(connection).CurrentValues.SetValues(connection with { Enabled = enabled });
        await database.SaveChangesAsync(token);
        return OperationResult.Completed((await ReadAsync(token)).Single(item => item.Id == id));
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
        return OperationResult.Completed((await ReadAsync(token)).SelectMany(item => item.Modules).Single(item => item.Id == id));
    }

    public async Task<OperationResult> SetBacnetDeviceEnabledAsync(Guid id, bool enabled, CancellationToken token)
    {
        BacnetDevice? device = await database.Set<BacnetDevice>().SingleOrDefaultAsync(item => item.DeviceId == id, token);
        if (device is null)
        {
            return OperationResult.Missing;
        }

        database.Entry(device).CurrentValues.SetValues(device with { Enabled = enabled });
        await database.SaveChangesAsync(token);
        return OperationResult.Completed((await ReadBacnetAsync(token)).Single(item => item.Id == id));
    }

    private async Task<List<BacnetStatus>> ReadBacnetAsync(CancellationToken token)
    {
        var devices = await (
            from settings in database.Set<BacnetDevice>().AsNoTracking()
            join device in database.Set<Device>().AsNoTracking() on settings.DeviceId equals device.Id
            orderby device.Name, device.Id
            select new { Settings = settings, device.Name }).ToListAsync(token);

        return [.. devices.Select(item =>
        {
            ModuleStatus current = ModuleOf(true, item.Settings.DeviceId, item.Name, 0, item.Settings.Enabled);
            return new BacnetStatus(current.Id, current.Name, item.Settings.Address.ToString(), item.Settings.Port,
                current.Enabled, current.State, current.Reason, current.Since, current.LastSuccessAt);
        })];
    }

    private async Task<List<ConnectionStatus>> ReadAsync(CancellationToken token)
    {
        List<ModbusConnection> connections = await database.Set<ModbusConnection>().AsNoTracking()
            .OrderBy(item => item.Transport).ThenBy(item => item.Host).ThenBy(item => item.Port)
            .ThenBy(item => item.SerialPort).ToListAsync(token);
        var modules = await (
            from settings in database.Set<ModbusDevice>().AsNoTracking()
            join device in database.Set<Device>().AsNoTracking() on settings.DeviceId equals device.Id
            orderby settings.UnitId, device.Name
            select new { settings.DeviceId, settings.ConnectionId, settings.UnitId, settings.Enabled, device.Name })
            .ToListAsync(token);

        return [.. connections.Select(connection =>
        {
            List<ModuleStatus> own = [.. modules.Where(module => module.ConnectionId == connection.Id)
                .Select(module => ModuleOf(connection.Enabled, module.DeviceId, module.Name, module.UnitId, module.Enabled))];
            return ConnectionOf(connection, own);
        })];
    }

    private ModuleStatus ModuleOf(bool connectionEnabled, Guid id, string name, int unitId, bool enabled)
    {
        ModuleHealth? current = health.Module(id);
        if (!connectionEnabled || !enabled)
        {
            return new ModuleStatus(id, name, unitId, enabled, Disabled, null, null, current?.LastSuccessAt);
        }

        return current is null
            ? new ModuleStatus(id, name, unitId, enabled, Unknown, null, null, null)
            : new ModuleStatus(id, name, unitId, enabled, current.Normal ? Normal : Abnormal, current.Reason,
                current.Since, current.LastSuccessAt);
    }

    internal static ConnectionStatus ConnectionOf(ModbusConnection connection, List<ModuleStatus> modules)
    {
        ConnectionStatus Build(string state, CommunicationReason? reason, DateTime? since, int abnormal) =>
            new(connection.Id, connection.Transport, connection.Host, connection.Port, connection.SerialPort,
                connection.Enabled, state, reason, since, modules.Max(module => module.LastSuccessAt), abnormal, modules);

        if (!connection.Enabled)
        {
            return Build(Disabled, null, null, 0);
        }

        List<ModuleStatus> abnormal = [.. modules.Where(module => module.State == Abnormal)];
        if (abnormal.Count > 0)
        {
            // 只有所有異常模組都是連線失敗，或都是連線逾時，才把原因提升到連線；否則由畫面顯示異常模組個數。
            string?[] kinds = [.. abnormal.Select(module => module.Reason?.Kind).Distinct()];
            CommunicationReason? reason = kinds is [CommunicationFailure.ConnectionFailed or CommunicationFailure.Timeout]
                ? new CommunicationReason(kinds[0]!, null, null, null) : null;
            return Build(Abnormal, reason, abnormal.Min(module => module.Since), abnormal.Count);
        }

        return Build(modules.Any(module => module.State == Normal) ? Normal : Unknown, null, null, 0);
    }
}
