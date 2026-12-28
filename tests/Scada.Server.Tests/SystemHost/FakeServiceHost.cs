using Scada.Server.Modules.SystemHost;

namespace Scada.Server.Tests.SystemHost;

internal sealed class FakeServiceHost : IServiceHost
{
    public bool Installed { get; set; } = true;

    public List<string> Steps { get; init; } = [];

    public void ReportFailure() => Steps.Add("failure");
}
