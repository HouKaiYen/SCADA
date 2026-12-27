using Scada.Server.Modules.Sampling.Acquisition;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Sampling;

internal static class SamplingModule
{
    public static void AddSampling(this IServiceCollection services)
    {
        services.AddSingleton<SamplingProgress>();
        services.AddSingleton<ISamplingProgress>(provider => provider.GetRequiredService<SamplingProgress>());
        services.AddHostedService<SamplingWorker>();
        services.AddScoped<SimulatorService>();
    }
}
