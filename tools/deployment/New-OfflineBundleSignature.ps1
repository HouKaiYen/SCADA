param(
    [Parameter(Mandatory)][string]$Bundle,
    [Parameter(Mandatory)][string]$PrivateKeyFile,
    [Parameter(Mandatory)][string]$SignatureFile
)

$ErrorActionPreference = 'Stop'
$bundlePath = (Get-Item -LiteralPath $Bundle).FullName
$outputPath = [IO.Path]::GetFullPath($SignatureFile, (Get-Location).Path)
$rsa = [Security.Cryptography.RSA]::Create()
try {
    $rsa.ImportFromPem((Get-Content -LiteralPath $PrivateKeyFile -Raw))
    if ($rsa.KeySize -lt 3072) { throw 'The release RSA key must be at least 3072 bits.' }
    $inputStream = [IO.File]::OpenRead($bundlePath)
    try {
        $signature = $rsa.SignData($inputStream, [Security.Cryptography.HashAlgorithmName]::SHA256,
            [Security.Cryptography.RSASignaturePadding]::Pss)
    } finally { $inputStream.Dispose() }
} finally { $rsa.Dispose() }

$outputStream = [IO.File]::Open($outputPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
try {
    $outputStream.Write($signature, 0, $signature.Length)
} finally { $outputStream.Dispose() }
