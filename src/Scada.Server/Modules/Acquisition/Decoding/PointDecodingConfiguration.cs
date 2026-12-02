using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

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

    public static void Configure(ModelBuilder model)
    {
        model.Entity<PointDecodingConfiguration>(entity =>
        {
            entity.ToTable("scada_point_decoding");
            entity.HasKey(item => item.PointId);
            entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever();
            entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken();
            entity.Property(item => item.Definition).HasColumnName("definition").HasColumnType("jsonb");
            entity.HasOne<EquipmentData.Point>().WithMany().HasForeignKey(item => item.PointId);
        });
    }
}
