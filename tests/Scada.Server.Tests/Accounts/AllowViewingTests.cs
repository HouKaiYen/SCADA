using Scada.Server.Modules.CommunicationStatus;
using System.Reflection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.AspNetCore.SignalR;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Tests.Accounts;

public sealed class AllowViewingTests
{
    /// <summary>
    /// 僅供查看的工作階段能用的全部控制器動作與即時介面方法。清單以外一律拒絕；
    /// 要新增放行項目時必須同時改這裡，讓審查看得到。新增項目必須沒有副作用（登入與登出除外）。
    /// </summary>
    private static readonly string[] Allowed =
    [
        "AccountsController.CapabilitiesAsync",
        "AccountsController.LoginAsync",
        "AccountsController.LogoutAsync",
        "AccountsController.PermissionsAsync",
        "AlarmGroupsController.GetAsync",
        "AlarmReactionsController.GetAsync",
        "AlarmsController.CountAsync",
        "AlarmsController.EventAsync",
        "AlarmsController.ListAsync",
        "CameraController.ListAsync",
        "CameraStreamController.PlayAsync",
        "CommunicationStatusController.ListAsync",
        "ControlConflictController.ListAsync",
        "ControlGroupController.GetAsync",
        "ControlGroupController.ListAsync",
        "ControlTargetController.HistoryAsync",
        "ControlTargetController.SummariesAsync",
        "ElevatorCameraController.ListAsync",
        "EquipmentInterlockController.GetAsync",
        "EquipmentInterlockController.ListAsync",
        "EquipmentInterlockController.SwitchAsync",
        "MeterComparisonController.GetAsync",
        "MeterController.GetAsync",
        "MeterController.ListAsync",
        "MeterReadingController.GetBillingUsageAsync",
        "MeterReadingController.GetMeterHistoryAsync",
        "MeterReadingController.GetPeriodUsagesAsync",
        "MeterReadingController.GetUsagesAsync",
        "MeterReadingController.GetVirtualMeterHistoryAsync",
        "MeterSettingsController.GetCardOrderAsync",
        "MeterSettingsController.GetSamplingAsync",
        "MeterSettingsController.GetTariffAsync",
        "OperationLogController.ListAsync",
        "PointReadingsController.HistoryAsync",
        "PointTrendsController.ReadAsync",
        "RealtimeHub",
        "RealtimeHub.SubscribeScreen",
        "RealtimeHub.UnsubscribeScreen",
        "RecordedPointsController.RecordedAsync",
        "ReportsController.ReadAsync",
        "RunStatusController.Read",
        "ScheduleController.GetAsync",
        "ScheduleController.ListAsync",
        "ScheduleController.OccurrencesAsync",
        "ScreensController.SnapshotAsync",
        "SiteConfigurationController.GetAsync",
        "SitePlansController.GetAsync",
        "SubsystemGraphicsController.GetBoardAsync",
        "SubsystemGraphicsController.GetLayoutAsync",
        "SubsystemGraphicsController.GetSettingsAsync",
        "TariffRateController.ListAsync",
        "VirtualButtonController.GetAsync",
        "VirtualButtonController.ListAsync",
        "VirtualMeterController.GetAsync",
        "VirtualMeterController.ListAsync",
    ];

    [Fact]
    public void OnlyListedActionsAndHubMethodsAreOpenToViewOnlySessions()
    {
        Type[] types = [.. typeof(AllowViewingAttribute).Assembly.GetTypes()
            .Where(type => typeof(ControllerBase).IsAssignableFrom(type) || typeof(Hub).IsAssignableFrom(type))];
        IEnumerable<string> marked = types.SelectMany(type => type
            .GetMethods(BindingFlags.Instance | BindingFlags.Public | BindingFlags.DeclaredOnly)
            .Where(method => method.IsDefined(typeof(AllowViewingAttribute)))
            .Select(method => $"{type.Name}.{method.Name}")
            // 類別上的標示會放行整個類別；只有即時介面的連線端點可以這樣標示。
            .Concat(type.IsDefined(typeof(AllowViewingAttribute)) ? [type.Name] : []));

        Assert.Equal(Allowed, marked.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void MarkedControllerActionsDoNotModifyExceptSigningInAndOut()
    {
        IEnumerable<string> writes = typeof(AllowViewingAttribute).Assembly.GetTypes()
            .Where(type => typeof(ControllerBase).IsAssignableFrom(type))
            .SelectMany(type => type.GetMethods(BindingFlags.Instance | BindingFlags.Public | BindingFlags.DeclaredOnly))
            .Where(method => method.IsDefined(typeof(AllowViewingAttribute))
                && method.GetCustomAttributes<HttpMethodAttribute>().SelectMany(item => item.HttpMethods).Any(verb => verb != "GET"))
            .Select(method => method.Name);

        Assert.Equal(["LoginAsync", "LogoutAsync"], writes.Order(StringComparer.Ordinal));
    }
}
