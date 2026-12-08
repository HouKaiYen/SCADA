param(
    [Parameter(Mandatory)][string]$Bundle,
    [Parameter(Mandatory)][string]$PublicKeyFile,
    [Parameter(Mandatory)][string]$SignatureFile,
    [string]$VerifiedDirectory
)

$ErrorActionPreference = 'Stop'
$bundlePath = (Get-Item -LiteralPath $Bundle).FullName
$signaturePath = (Get-Item -LiteralPath $SignatureFile).FullName
$publicKey = Get-Content -LiteralPath $PublicKeyFile -Raw
if ($publicKey -cnotmatch '\A\s*-----BEGIN PUBLIC KEY-----[\sA-Za-z0-9+/=]+-----END PUBLIC KEY-----\s*\z') {
    throw 'The trusted release key must be a PEM public key.'
}

$rsa = [Security.Cryptography.RSA]::Create()
try {
    $rsa.ImportFromPem($publicKey)
    if ($rsa.KeySize -lt 3072) { throw 'The trusted release RSA key must be at least 3072 bits.' }
    $signatureStream = [IO.File]::OpenRead($signaturePath)
    try {
        if ($signatureStream.Length -ne [Math]::Ceiling($rsa.KeySize / 8)) {
            throw 'The offline bundle signature has an invalid length.'
        }
        $signature = [byte[]]::new([int]$signatureStream.Length)
        $signatureStream.ReadExactly($signature)
    } finally { $signatureStream.Dispose() }

    $inputStream = [IO.File]::OpenRead($bundlePath)
    try {
        if (!$rsa.VerifyData($inputStream, $signature, [Security.Cryptography.HashAlgorithmName]::SHA256,
                [Security.Cryptography.RSASignaturePadding]::Pss)) {
            throw 'The offline bundle signature is invalid.'
        }

        if ($VerifiedDirectory) {
            $destination = [IO.Path]::TrimEndingDirectorySeparator(
                [IO.Path]::GetFullPath($VerifiedDirectory, (Get-Location).Path))
            if (Test-Path -LiteralPath $destination) { throw 'The verified output directory must be new.' }
            $parent = (Get-Item -LiteralPath ([IO.Path]::GetDirectoryName($destination))).FullName
            $stage = [IO.Path]::GetFullPath((Join-Path $parent ('.scada-verified-' + [Guid]::NewGuid().ToString('N'))))
            if (![IO.Path]::GetDirectoryName($stage).Equals($parent, [StringComparison]::OrdinalIgnoreCase)) {
                throw 'The staging directory must be inside the verified output parent.'
            }
            New-Item -ItemType Directory -Path $stage -ErrorAction Stop | Out-Null
            try {
                $inputStream.Position = 0
                $archive = [IO.Compression.ZipArchive]::new($inputStream, [IO.Compression.ZipArchiveMode]::Read, $true)
                try {
                    [IO.Compression.ZipFileExtensions]::ExtractToDirectory($archive, $stage, $false)
                } finally { $archive.Dispose() }
                [IO.Directory]::Move($stage, $destination)
            } finally {
                if (Test-Path -LiteralPath $stage -PathType Container) {
                    Remove-Item -LiteralPath $stage -Recurse -Force
                }
            }
        }
    } finally { $inputStream.Dispose() }
} finally { $rsa.Dispose() }

Write-Output 'Offline bundle signature verified.'
