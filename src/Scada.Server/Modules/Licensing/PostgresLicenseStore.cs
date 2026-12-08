using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Licensing;

internal sealed class PostgresLicenseStore(ScadaDbContext database)
{
    public async Task SaveAsync(OfflineLicense.Document document, CancellationToken cancellationToken)
    {
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO scada_offline_license (payload, signature)
            VALUES ({document.Payload}, {document.Signature})
            ON CONFLICT (singleton) DO UPDATE SET payload = EXCLUDED.payload, signature = EXCLUDED.signature
            """, cancellationToken);
    }

    public Task<OfflineLicense.Document?> ReadAsync(CancellationToken cancellationToken) =>
        database.Set<EquipmentData.StoredLicense>().AsNoTracking()
            .Select(license => new OfflineLicense.Document(license.Payload, license.Signature))
            .SingleOrDefaultAsync(cancellationToken);

    public async Task<OfflineLicense.Document?> ReadForActivationAsync(CancellationToken cancellationToken)
    {
        await database.Database.ExecuteSqlRawAsync("LOCK TABLE scada_offline_license IN SHARE MODE", cancellationToken);
        return await ReadAsync(cancellationToken);
    }
}
