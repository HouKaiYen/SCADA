using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Scada.Server.Database.Migrations;

[DbContext(typeof(ScadaDbContext))]
[Migration("20261203010000_DemandConfiguration")]
public sealed class DemandConfiguration : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
            CREATE TABLE scada_demand_configuration (
                singleton boolean PRIMARY KEY CHECK (singleton),
                configuration jsonb NOT NULL
            )
            """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("DROP TABLE scada_demand_configuration");
}
