Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$script:LicenseFileName = 'scada-license.json'

# 與伺服器 UsbDrive.FromInstance 相同：廠商、產品與序號的雜湊；沒有自身序號時回傳 $null。
function Get-DriveIdentity([Parameter(Mandatory)][string]$InstanceId) {
    $parts = $InstanceId.ToUpperInvariant().Split('\')
    if ($parts.Count -ne 3 -or $parts[2].Length -lt 2 -or $parts[2][1] -eq '&') { return $null }
    $bytes = [Text.Encoding]::UTF8.GetBytes("scada-usb-v1:$($parts[1])\$($parts[2])")
    [Convert]::ToHexStringLower([Security.Cryptography.SHA256]::HashData($bytes))
}

# 部分廉價隨身碟整批使用同一組序號，不適合用來授權。
function Test-SuspiciousSerial([Parameter(Mandatory)][string]$InstanceId) {
    $serial = $InstanceId.Split('\')[-1] -replace '&\d+$', ''
    ($serial.Length -lt 8) -or ($serial -match '^(.)\1+$') -or ('0123456789ABCDEF0123456789ABCDEF'.Contains($serial.ToUpperInvariant()))
}

function Get-LicenseDrive {
    foreach ($disk in Get-CimInstance Win32_DiskDrive) {
        $parent = (Get-PnpDeviceProperty -InstanceId $disk.PNPDeviceID -KeyName DEVPKEY_Device_Parent -ErrorAction SilentlyContinue).Data
        if ($parent -notlike 'USB\VID_*') { continue }
        $letters = $disk | Get-CimAssociatedInstance -ResultClassName Win32_DiskPartition |
            Get-CimAssociatedInstance -ResultClassName Win32_LogicalDisk | ForEach-Object DeviceID
        [pscustomobject]@{
            Name       = $disk.Model
            Letters    = @($letters)
            DriveId    = Get-DriveIdentity $parent
            Suspicious = Test-SuspiciousSerial $parent
        }
    }
}

function New-License {
    param(
        [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{64}$')][string]$DriveId,
        [Parameter(Mandatory)][ValidateRange(1, [int]::MaxValue)][int]$PointLimit,
        [Parameter(Mandatory)][string]$PrivateKeyFile,
        [Nullable[datetime]]$ExpiresOn,
        [securestring]$Password
    )
    $content = [ordered]@{
        version    = 2
        driveId    = $DriveId
        pointLimit = $PointLimit
        issuedAt   = [DateTimeOffset]::Now.ToString('o')
    }
    if ($ExpiresOn) { $content.expiresOn = $ExpiresOn.ToString('yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture) }
    $payload = [Text.Encoding]::UTF8.GetBytes(($content | ConvertTo-Json -Compress))

    $pem = Get-Content -LiteralPath $PrivateKeyFile -Raw
    $rsa = [Security.Cryptography.RSA]::Create()
    try {
        if ($pem -match 'BEGIN ENCRYPTED PRIVATE KEY') {
            if (-not $Password) { $Password = Read-Host '發證金鑰密碼' -AsSecureString }
            $rsa.ImportFromEncryptedPem($pem, [Net.NetworkCredential]::new('', $Password).Password)
        } else {
            $rsa.ImportFromPem($pem)
        }
        if ($rsa.KeySize -lt 3072) { throw '發證金鑰至少需要 3072 位元。' }
        $signature = $rsa.SignData($payload, [Security.Cryptography.HashAlgorithmName]::SHA256,
            [Security.Cryptography.RSASignaturePadding]::Pss)
    } finally {
        $rsa.Dispose()
    }
    [ordered]@{
        payload   = [Convert]::ToBase64String($payload)
        signature = [Convert]::ToBase64String($signature)
    } | ConvertTo-Json
}

Export-ModuleMember -Function Get-DriveIdentity, Test-SuspiciousSerial, Get-LicenseDrive, New-License -Variable LicenseFileName
