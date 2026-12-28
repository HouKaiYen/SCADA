using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.EquipmentControl.Permissions;

namespace Scada.Server.Modules.EquipmentControl.Writing;

/// <summary>模擬點位的控制：受理階段檢查並產生待寫入的命令，之後寫入與確認回饋。</summary>
internal sealed class SimulatedControlWriter(IConfiguration configuration, ManualControlAuthorization authorization,
    SimulatedPointDriver driver) : IPointControlWriter
{
    /// <summary>不是模擬點位、值無法寫入、未設定可寫入、沒有授權或找不到回饋位址時為 null。</summary>
    public async Task<Prepared?> PrepareAsync(ScadaDbContext database, RoleAccess access, Target? target,
        EquipmentControlAudit audit, EquipmentControlRequest request, CancellationToken token)
    {
        IConfigurationSection settings = configuration.GetSection($"EquipmentControl:Points:{request.PointId}");
        if (!double.IsFinite(request.Value) || !Enum.IsDefined(request.Source)
            || target is null || !settings.GetValue<bool>("Writable"))
        {
            return null;
        }

        if (request.Source == EquipmentCommandSource.Manual
            && !await authorization.CanWriteManuallyAsync(access, request.Actor, target, request.Value, token))
        {
            audit.Reason = ControlReasons.Forbidden;
            return null;
        }

        Guid feedbackId = settings.GetValue<Guid?>("FeedbackPointId") ?? request.PointId;
        string? feedbackAddress = await ControlTargetReader.FeedbackAddressAsync(database, target.DeviceId, feedbackId, token);
        if (feedbackAddress is null)
        {
            return null;
        }

        TimeSpan timeout = TimeSpan.FromMilliseconds(Math.Clamp(settings.GetValue("FeedbackTimeoutMs", 1000), 50, 10000));
        return new Prepared(audit, request.Source, target, feedbackAddress, timeout);
    }

    public bool Handles(Prepared item) => item.Write is null;

    public Task<bool> WriteAsync(Prepared item, CancellationToken token)
    {
        driver.SetReading(item.Target.Address, item.Audit.Value);
        return Task.FromResult(true);
    }

    public async Task<double?> ObserveAsync(Prepared item, CancellationToken token) =>
        await driver.ReadAsync(item.FeedbackAddress, token);
}
