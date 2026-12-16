namespace Scada.Server.Modules.Licensing;

internal sealed class LicensingService(OfflineLicense validator, PostgresLicenseStore store)
{
    public bool IsConfigured => validator.IsConfigured;

    public async Task<OfflineLicense.Grant?> StatusAsync(CancellationToken cancellationToken)
    {
        OfflineLicense.Document? document = await store.ReadAsync(cancellationToken);
        return document is null ? null : validator.Verify(document);
    }

    public async Task<OfflineLicense.Grant?> ImportAsync(OfflineLicense.Document document, CancellationToken cancellationToken)
    {
        OfflineLicense.Grant? grant = validator.Verify(document);
        if (grant is not null)
        {
            await store.SaveAsync(document, cancellationToken);
        }

        return grant;
    }
}
