param(
    [Parameter(Mandatory)][string]$RequestFile,
    [Parameter(Mandatory)][string]$PrivateKeyFile,
    [Parameter(Mandatory)][ValidateRange(1, 2147483647)][int]$PointLimit,
    [Parameter(Mandatory)][string]$OutputFile
)

$ErrorActionPreference = 'Stop'
$request = Get-Content -LiteralPath $RequestFile -Raw | ConvertFrom-Json
if ($request.version -ne 1 -or $request.hostId -cnotmatch '^[0-9a-f]{64}$') {
    throw 'Invalid SCADA license request.'
}

$payload = [Text.Encoding]::UTF8.GetBytes((@{
    version = 1
    hostId = $request.hostId
    pointLimit = $PointLimit
} | ConvertTo-Json -Compress))

$rsa = [Security.Cryptography.RSA]::Create()
try {
    $rsa.ImportFromPem((Get-Content -LiteralPath $PrivateKeyFile -Raw))
    if ($rsa.KeySize -lt 3072) { throw 'The issuer RSA key must be at least 3072 bits.' }
    $signature = $rsa.SignData($payload, [Security.Cryptography.HashAlgorithmName]::SHA256,
        [Security.Cryptography.RSASignaturePadding]::Pss)
} finally {
    $rsa.Dispose()
}

$document = @{
    payload = [Convert]::ToBase64String($payload)
    signature = [Convert]::ToBase64String($signature)
} | ConvertTo-Json
$document | Out-File -LiteralPath $OutputFile -Encoding utf8NoBOM -NoClobber
