using Microsoft.EntityFrameworkCore;

namespace Scada.Server.Modules.Points;

internal sealed record PointBindingChange(Guid Id, Guid PointId, string PreviousAddress, string Address,
    string Actor, DateTimeOffset ChangedAt)
{
    public static void Configure(ModelBuilder model) => model.Entity<PointBindingChange>(changes =>
    {
        changes.ToTable("scada_point_binding_changes");
        changes.HasKey(change => change.Id);
        changes.HasIndex(change => new { change.PointId, change.ChangedAt });
    });
}
