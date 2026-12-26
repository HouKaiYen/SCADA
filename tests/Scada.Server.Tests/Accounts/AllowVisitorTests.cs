using System.Reflection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.AspNetCore.SignalR;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Tests.Accounts;

public sealed class AllowVisitorTests
{
    /// <summary>
    /// 未登入的訪客能用的全部控制器動作與即時介面方法（比僅供查看少）。清單以外一律拒絕；
    /// 要新增放行項目時必須同時改這裡，且該項目的內容必須依開放的子系統過濾。
    /// </summary>
    private static readonly string[] Allowed =
    [
        "AlarmGroupsController.GetAsync",
        "AlarmReactionsController.GetAsync",
        "AlarmsController.CountAsync",
        "AlarmsController.EventAsync",
        "AlarmsController.ListAsync",
        "ControlTargetController.HistoryAsync",
        "ControlTargetController.SummariesAsync",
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
        "RealtimeHub",
        "RealtimeHub.SubscribeScreen",
        "RealtimeHub.UnsubscribeScreen",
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
        "VirtualMeterController.GetAsync",
        "VirtualMeterController.ListAsync",
    ];

    private static IEnumerable<MethodInfo> Marked<TAttribute>() where TAttribute : Attribute =>
        typeof(AllowVisitorAttribute).Assembly.GetTypes()
            .Where(type => typeof(ControllerBase).IsAssignableFrom(type) || typeof(Hub).IsAssignableFrom(type))
            .SelectMany(type => type.GetMethods(BindingFlags.Instance | BindingFlags.Public | BindingFlags.DeclaredOnly))
            .Where(method => method.IsDefined(typeof(TAttribute)));

    [Fact]
    public void OnlyListedActionsAndHubMethodsAreOpenToVisitors()
    {
        IEnumerable<string> marked = Marked<AllowVisitorAttribute>()
            .Select(method => $"{method.DeclaringType!.Name}.{method.Name}")
            .Concat(typeof(AllowVisitorAttribute).Assembly.GetTypes()
                .Where(type => type.IsDefined(typeof(AllowVisitorAttribute))).Select(type => type.Name));

        Assert.Equal(Allowed, marked.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void VisitorsNeverGetMoreThanViewOnlySessionsAndOnlyRead()
    {
        foreach (MethodInfo method in Marked<AllowVisitorAttribute>())
        {
            Assert.True(method.IsDefined(typeof(AllowViewingAttribute)), method.Name);
            Assert.DoesNotContain(method.GetCustomAttributes<HttpMethodAttribute>().SelectMany(item => item.HttpMethods),
                verb => verb != "GET");
        }
    }
}
