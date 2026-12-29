using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Tests.Database;

namespace Scada.Server.Tests.Graphics;

public sealed class EquipmentDisplayMigrationTests
{
    [SkippableFact]
    public async Task ExistingEquipmentInheritsMarkerNameWithoutChangingCardVisibility()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync("20261228072220_DeviceTemplatePointSettings");
        await using ScadaDbContext db = temporary.Open();
        await db.Database.ExecuteSqlRawAsync("""
            INSERT INTO scada_site_subsystems (id, enabled, sort_order)
              VALUES ('hvac', true, 0), ('safety', true, 1) ON CONFLICT DO NOTHING;
            INSERT INTO scada_graphic_settings (subsystem_id, marker_size, show_labels, revision)
              VALUES ('hvac', 60, true, 1);
            INSERT INTO scada_equipment (id, name, subsystem_id, show_beside_plan, revision)
              VALUES (gen_random_uuid(), 'A', 'hvac', false, 1), (gen_random_uuid(), 'B', 'safety', true, 1);
            """);
        await db.Database.MigrateAsync();
        string[] rows = await db.Database.SqlQueryRaw<string>("""
            SELECT name || ':' || show_marker_name::text || ':' || show_beside_plan::text AS "Value"
            FROM scada_equipment ORDER BY name
            """).ToArrayAsync();
        Assert.Equal(["A:true:false", "B:false:true"], rows);
    }
}
