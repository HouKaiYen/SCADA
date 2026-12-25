using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Points;

internal static class PointsModule
{
    public static void AddPoints(this IServiceCollection services)
    {
        services.AddScoped<PointActivation>();
        services.AddScoped<PointBindingService>();
        services.AddScoped<ProtocolPointBindings>();
        services.AddScoped<IPointBindingImportTarget, PointBindingImportTarget>();
        services.AddScoped<PointBindingImports>();
        services.AddScoped<PointReferenceStore>();
        services.AddScoped<IAuditTargetNameSource, PointAuditTargetNames>();
    }
}
