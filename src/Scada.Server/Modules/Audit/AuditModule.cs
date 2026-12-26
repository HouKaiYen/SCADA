namespace Scada.Server.Modules.Audit;

internal static class AuditModule
{
    public static void AddAudit(this IServiceCollection services)
    {
        services.AddScoped<AuditStore>();
        services.AddScoped<AuditTargetNames>();
        services.AddScoped<ExportAudit>();
        services.AddSingleton<IAuditLog, AuditLog>();
    }
}
