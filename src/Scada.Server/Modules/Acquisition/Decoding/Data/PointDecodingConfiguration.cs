using System.Text.Json;
using System.Text.Json.Serialization;

namespace Scada.Server.Modules.Acquisition.Decoding;

/// <summary>點位解碼設定：來源位址存在 Sources（資料表），其餘參數存在 Definition（JSON）。</summary>
internal sealed class PointDecodingConfiguration
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false) },
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public Guid PointId { get; init; }
    public int Revision { get; set; }
    public required string Definition { get; set; }
    public List<PointDecodingSource> Sources { get; set; } = [];

    public PointDecodingRule ReadRule()
    {
        PointDecodingRule parameters = JsonSerializer.Deserialize<PointDecodingRule>(Definition, Json)!;
        return parameters with
        {
            Sources = SourcesOf(PointDecodingSource.Value).ToArray(),
            DecimalPlacesSource = SourcesOf(PointDecodingSource.Decimals).Cast<Guid?>().SingleOrDefault(),
            MultiplierSource = SourcesOf(PointDecodingSource.Multiplier).Cast<Guid?>().SingleOrDefault()
        };
    }

    public void WriteRule(PointDecodingRule rule)
    {
        Definition = JsonSerializer.Serialize(rule with { Sources = null!, DecimalPlacesSource = null, MultiplierSource = null }, Json);
        Sources =
        [
            .. rule.Sources.Select((source, index) => new PointDecodingSource(PointDecodingSource.Value, index, source)),
            .. Optional(PointDecodingSource.Decimals, rule.DecimalPlacesSource),
            .. Optional(PointDecodingSource.Multiplier, rule.MultiplierSource)
        ];
    }

    private IEnumerable<Guid> SourcesOf(string role) =>
        Sources.Where(source => source.Role == role).OrderBy(source => source.Ordinal).Select(source => source.SourcePointId);

    private static IEnumerable<PointDecodingSource> Optional(string role, Guid? source) =>
        source is Guid id ? [new PointDecodingSource(role, 0, id)] : [];
}
