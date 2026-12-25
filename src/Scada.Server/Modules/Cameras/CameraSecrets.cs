using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;

namespace Scada.Server.Modules.Cameras;

/// <summary>攝影機密碼的加解密；金鑰不在資料庫，單獨取得資料庫看不到密碼。</summary>
internal sealed class CameraSecrets(IDataProtectionProvider provider)
{
    private readonly IDataProtector protector = provider.CreateProtector("Scada.Cameras.Password");

    public string Protect(string password) => protector.Protect(password);

    /// <summary>沒有密碼，或金鑰已更換而解不開時為 null，需重新輸入。</summary>
    public string? Reveal(string? protectedPassword)
    {
        if (protectedPassword is null)
        {
            return null;
        }

        try
        {
            return protector.Unprotect(protectedPassword);
        }
        catch (CryptographicException)
        {
            return null;
        }
    }
}
