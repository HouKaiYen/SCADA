namespace Scada.Server.Modules.Reports;

internal static class ReportsModule
{
    public static void AddReports(this IServiceCollection services)
    {
        services.AddScoped<ReportService>();
    }
}
