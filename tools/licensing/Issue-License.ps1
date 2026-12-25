<#
.SYNOPSIS
簽發 SCADA 授權檔。
.EXAMPLE
./Issue-License.ps1 -DriveLetter E: -PrivateKeyFile issuer.pem -PointLimit 100
插著要交給客戶的隨身碟，簽發永久授權並寫入隨身碟。
.EXAMPLE
./Issue-License.ps1 -RequestFile scada-license-request.json -OutputFile scada-license.json -PrivateKeyFile issuer.pem -PointLimit 200 -ExpiresOn 2027-06-30
由客戶的申請檔重新簽發，不需寄回隨身碟。
#>
[CmdletBinding(DefaultParameterSetName = 'Request')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Drive')][ValidatePattern('^[A-Za-z]:?$')][string]$DriveLetter,
    [Parameter(Mandatory, ParameterSetName = 'Request')][string]$RequestFile,
    [Parameter(Mandatory, ParameterSetName = 'Request')][string]$OutputFile,
    [Parameter(Mandatory)][string]$PrivateKeyFile,
    [Parameter(Mandatory)][int]$PointLimit,
    [Nullable[datetime]]$ExpiresOn,
    [securestring]$Password
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'ScadaLicensing.psm1') -Force

if ($PSCmdlet.ParameterSetName -eq 'Drive') {
    $letter = $DriveLetter.TrimEnd(':').ToUpperInvariant() + ':'
    $drive = Get-LicenseDrive | Where-Object { $_.Letters -contains $letter } | Select-Object -First 1
    if (-not $drive) { throw "$letter 不是 USB 隨身碟。" }
    if (-not $drive.DriveId) { throw '這支隨身碟沒有自身序號，不能用來授權，請換一支。' }
    if ($drive.Suspicious) { Write-Warning '這支隨身碟的序號看起來與其他隨身碟重複，建議換一支。' }
    $driveId = $drive.DriveId
    $target = Join-Path "$letter\" $LicenseFileName
} else {
    $request = Get-Content -LiteralPath $RequestFile -Raw | ConvertFrom-Json
    if ($request.version -ne 2) { throw '申請檔的格式版本不正確。' }
    $driveId = $request.driveId
    $target = $OutputFile
}

$license = New-License -DriveId $driveId -PointLimit $PointLimit -PrivateKeyFile $PrivateKeyFile -ExpiresOn $ExpiresOn -Password $Password
$license | Out-File -LiteralPath $target -Encoding utf8NoBOM -NoClobber:($PSCmdlet.ParameterSetName -eq 'Request')
Write-Output "已簽發 $PointLimit 點，$(if ($ExpiresOn) { '有效到 ' + $ExpiresOn.ToString('yyyy/MM/dd') } else { '永久有效' })：$target"
