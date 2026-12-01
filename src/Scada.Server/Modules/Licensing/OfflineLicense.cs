using System.Security.Cryptography;
using System.Text.Json;
using Npgsql;

namespace Scada.Server.Modules.Licensing;

internal sealed class OfflineLicense(IConfiguration configuration, IHostIdentity hostIdentity)
{
    internal sealed record Document(string? Payload, string? Signature);
    internal sealed record Grant(int Version, string HostId, int PointLimit);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private string? PublicKey => configuration["Licensing:PublicKey"]?.Trim();

    public bool IsConfigured => PublicKey is { } pem
        && pem.StartsWith("-----BEGIN PUBLIC KEY-----", StringComparison.Ordinal)
        && pem.EndsWith("-----END PUBLIC KEY-----", StringComparison.Ordinal);

    public async Task<int> ReadPointLimitAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, CancellationToken cancellationToken)
    {
        Document? document = await PostgresLicenseStore.ReadForActivationAsync(connection, transaction, cancellationToken);
        return document is null ? 0 : Verify(document)?.PointLimit ?? 0;
    }

    public Grant? Verify(Document document)
    {
        if (document.Payload is not { Length: > 0 and <= 2048 }
            || document.Signature is not { Length: > 0 and <= 2048 }
            || !IsConfigured)
        {
            return null;
        }

        try
        {
            byte[] bytes = Convert.FromBase64String(document.Payload);
            byte[] signature = Convert.FromBase64String(document.Signature);
            using RSA key = RSA.Create();
            key.ImportFromPem(PublicKey);
            if (key.KeySize < 3072
                || !key.VerifyData(bytes, signature, HashAlgorithmName.SHA256, RSASignaturePadding.Pss))
            {
                return null;
            }

            Grant? grant = JsonSerializer.Deserialize<Grant>(bytes, Json);
            return grant is { Version: 1, PointLimit: > 0 } && grant.HostId == hostIdentity.GetHostId() ? grant : null;
        }
        catch (Exception error) when (error is FormatException or CryptographicException or JsonException or ArgumentException)
        {
            return null;
        }
    }
}
