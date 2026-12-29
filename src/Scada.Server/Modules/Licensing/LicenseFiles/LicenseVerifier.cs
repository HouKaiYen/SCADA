using System.Security.Cryptography;
using System.Text.Json;

namespace Scada.Server.Modules.Licensing.LicenseFiles;

/// <summary>以內建公鑰離線驗證授權檔。只有偵錯版本可由設定指定公鑰，正式版本忽略該設定。</summary>
internal sealed class LicenseVerifier
{
    private const string KeyResource = "Scada.Server.license-public-key.pem";
    private const int MaxField = 2048;
    private const int MinKeySize = 3072;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly string? _publicKey;

    public LicenseVerifier(IConfiguration configuration)
    {
        _publicKey = BuiltInKey();
#if DEBUG
        _publicKey = configuration["Licensing:PublicKey"]?.Trim() ?? _publicKey;
#else
        _ = configuration;
#endif
    }

    /// <summary>程式是否帶有驗證公鑰。</summary>
    public bool IsConfigured => !string.IsNullOrWhiteSpace(_publicKey);

    /// <summary>簽章與內容都正確時回傳授權內容，否則為 null；不檢查隨身碟與期限。</summary>
    public LicenseGrant? Verify(LicenseDocument document)
    {
        if (document.Payload is not { Length: > 0 and <= MaxField }
            || document.Signature is not { Length: > 0 and <= MaxField } || !IsConfigured)
        {
            return null;
        }

        try
        {
            byte[] bytes = Convert.FromBase64String(document.Payload);
            using RSA key = RSA.Create();
            key.ImportFromPem(_publicKey);
            if (key.KeySize < MinKeySize || !key.VerifyData(bytes, Convert.FromBase64String(document.Signature),
                HashAlgorithmName.SHA256, RSASignaturePadding.Pss))
            {
                return null;
            }

            LicenseGrant? grant = JsonSerializer.Deserialize<LicenseGrant>(bytes, Json);
            return grant is { Version: 2, PointLimit: > 0, DriveId.Length: 64 } && grant.IssuedAt != default ? grant : null;
        }
        catch (Exception error) when (error is FormatException or CryptographicException or JsonException or ArgumentException)
        {
            return null;
        }
    }

    private static string? BuiltInKey()
    {
        using Stream? resource = typeof(LicenseVerifier).Assembly.GetManifestResourceStream(KeyResource);
        if (resource is null)
        {
            return null;
        }

        using StreamReader reader = new(resource);
        return reader.ReadToEnd();
    }
}
