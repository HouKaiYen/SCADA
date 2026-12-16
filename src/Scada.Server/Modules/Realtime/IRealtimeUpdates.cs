using Scada.Server.Modules.Acquisition;

namespace Scada.Server.Modules.Realtime;

internal interface IRealtimeUpdates
{
    Task PointSamplesChangedAsync(IReadOnlyList<PointSample> samples);
    Task AlarmsChangedAsync();
}
