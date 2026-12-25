<#
.SYNOPSIS
產生一組發證金鑰。私鑰以密碼加密，須由發證人員保管；公鑰要放進程式後重新建置。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$PrivateKeyFile,
    [Parameter(Mandatory)][string]$PublicKeyFile,
    [Parameter(Mandatory)][securestring]$Password
)
$ErrorActionPreference = 'Stop'
$plain = [Net.NetworkCredential]::new('', $Password).Password
if ($plain.Length -lt 12) { throw '發證金鑰密碼至少 12 個字元。' }
$rsa = [Security.Cryptography.RSA]::Create(3072)
try {
    $parameters = [Security.Cryptography.PbeParameters]::new([Security.Cryptography.PbeEncryptionAlgorithm]::Aes256Cbc,
        [Security.Cryptography.HashAlgorithmName]::SHA256, 600000)
    $rsa.ExportEncryptedPkcs8PrivateKeyPem($plain, $parameters) | Out-File -LiteralPath $PrivateKeyFile -Encoding ascii -NoClobber
    $rsa.ExportSubjectPublicKeyInfoPem() | Out-File -LiteralPath $PublicKeyFile -Encoding ascii -NoClobber
} finally {
    $rsa.Dispose()
}
Write-Output '已產生發證金鑰。私鑰遺失後就無法再簽發授權，請備份到安全的地方，不要放進程式碼。'
