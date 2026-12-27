using Scada.Server.Modules.Reliability.Calculation;

namespace Scada.Server.Modules.Reliability;

internal static class ReliabilityModule
{
    public static void AddReliability(this IServiceCollection services)
    {
        services.AddSingleton<ReliabilityTotals>();
        services.AddScoped<ReliabilityReader>();
        services.AddScoped<ReliabilityService>();
    }
}
