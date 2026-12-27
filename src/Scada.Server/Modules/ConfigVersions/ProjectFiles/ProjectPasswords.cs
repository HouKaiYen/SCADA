using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Scada.Server.Modules.Cameras;

namespace Scada.Server.Modules.ConfigVersions.ProjectFiles;

/// <summary>
/// 攝影機密碼在兩種保護之間轉換：版本內以本機金鑰加密，專案檔內以使用者設定的專案檔密碼加密。
/// 鍵為「資料表:識別碼」。專案檔密碼不保存。
/// </summary>
internal sealed class ProjectPasswords(CameraSecrets secrets)
{
    public const int MinLength = 8;
    public const int MaxLength = 128;
    private const int Iterations = 600_000;
    private const int KeySize = 32;

    private sealed record Sealed(byte[] Salt, byte[] Nonce, byte[] Tag, byte[] Data);

    /// <summary>把版本內的密碼改用專案檔密碼加密，並與設定內容綁在一起，不能移到別的專案檔。</summary>
    public byte[] Seal(string stored, string password, byte[] contentHash)
    {
        Dictionary<string, string> revealed = [];
        foreach ((string key, string value) in JsonSerializer.Deserialize<Dictionary<string, string>>(stored)!)
        {
            // 本機金鑰已更換而解不開的密碼原本就無法使用，不帶出
            if (secrets.Reveal(value) is { } text)
            {
                revealed[key] = text;
            }
        }

        byte[] plain = JsonSerializer.SerializeToUtf8Bytes(revealed);
        byte[] salt = RandomNumberGenerator.GetBytes(16);
        byte[] nonce = RandomNumberGenerator.GetBytes(AesGcm.NonceByteSizes.MaxSize);
        byte[] tag = new byte[AesGcm.TagByteSizes.MaxSize];
        byte[] data = new byte[plain.Length];
        using AesGcm cipher = new(KeyOf(password, salt), tag.Length);
        cipher.Encrypt(nonce, plain, data, tag, contentHash);
        return JsonSerializer.SerializeToUtf8Bytes(new Sealed(salt, nonce, tag, data), JsonSerializerOptions.Web);
    }

    /// <summary>解開專案檔內的密碼並改用本機金鑰加密；密碼不正確或內容被改過時為 null。</summary>
    public string? Open(byte[] content, string password, byte[] contentHash)
    {
        try
        {
            Sealed? item = JsonSerializer.Deserialize<Sealed>(content, JsonSerializerOptions.Web);
            if (item is not { Salt: not null, Nonce: not null, Tag.Length: 16, Data: not null })
            {
                return null;
            }

            byte[] plain = new byte[item.Data.Length];
            using AesGcm cipher = new(KeyOf(password, item.Salt), item.Tag.Length);
            cipher.Decrypt(item.Nonce, item.Data, item.Tag, plain, contentHash);
            return JsonSerializer.Serialize(JsonSerializer.Deserialize<Dictionary<string, string>>(plain)!
                .ToDictionary(entry => entry.Key, entry => secrets.Protect(entry.Value)));
        }
        catch (Exception error) when (error is CryptographicException or JsonException or ArgumentException)
        {
            return null;
        }
    }

    private static byte[] KeyOf(string password, byte[] salt) => Rfc2898DeriveBytes.Pbkdf2(
        Encoding.UTF8.GetBytes(password), salt, Iterations, HashAlgorithmName.SHA256, KeySize);
}
