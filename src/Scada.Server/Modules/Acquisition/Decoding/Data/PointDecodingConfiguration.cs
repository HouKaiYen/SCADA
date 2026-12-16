using System.Text.Json;
using System.Text.Json.Serialization;

namespace Scada.Server.Modules.Acquisition.Decoding;

internal sealed class PointDecodingConfiguration
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false) }
    };

    public Guid PointId { get; init; }
    public int Revision { get; set; }
    public required string Definition { get; set; }

    public PointDecodingRule ReadRule() => JsonSerializer.Deserialize<PointDecodingRule>(Definition, Json)!;

    public static string WriteRule(PointDecodingRule rule) => JsonSerializer.Serialize(rule, Json);
}
