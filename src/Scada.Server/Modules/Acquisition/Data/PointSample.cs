using Scada.Server.Modules.Acquisition.Decoding;

namespace Scada.Server.Modules.Acquisition;

internal sealed record PointSample(Guid PointId, DateTime SampledAt, double? Value, string Quality)
{
    internal string Version => SampledAt.ToString("yyyy-MM-dd'T'HH:mm:ss.ffffff'Z'",
        System.Globalization.CultureInfo.InvariantCulture);
}
