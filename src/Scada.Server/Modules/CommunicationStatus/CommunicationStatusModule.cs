
namespace Scada.Server.Modules.CommunicationStatus;

internal static class CommunicationStatusModule
{
    public static void AddCommunicationStatus(this IServiceCollection services)
    {
        services.AddSingleton<CommunicationHealth>();
        services.AddScoped<CommunicationStatusService>();
    }
}
