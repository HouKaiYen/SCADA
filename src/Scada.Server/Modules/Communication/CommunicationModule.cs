
namespace Scada.Server.Modules.Communication;

internal static class CommunicationModule
{
    public static void AddCommunication(this IServiceCollection services)
    {
        services.AddSingleton<SimulatedPointDriver>();
        services.AddSingleton<IPointReader>(provider => provider.GetRequiredService<SimulatedPointDriver>());
        services.AddSingleton<RawReadingCache>();
    }
}
