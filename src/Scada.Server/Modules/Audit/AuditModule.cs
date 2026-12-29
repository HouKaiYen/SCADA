namespace Scada.Server.Modules.Audit;

internal static class AuditModule
{
    public static void AddAudit(this IServiceCollection services)
    {
        services.AddScoped<AuditReader>();
        services.AddScoped<AuditTargetNames>();
        services.AddScoped<ExportService>();
        services.AddSingleton<IAuditLog, AuditLog>();
    }
}
