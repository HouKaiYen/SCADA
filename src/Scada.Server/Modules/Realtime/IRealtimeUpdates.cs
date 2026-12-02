namespace Scada.Server.Modules.Realtime;

internal interface IRealtimeUpdates
{
    Task PointSamplesChangedAsync();
    Task AlarmsChangedAsync();
}
