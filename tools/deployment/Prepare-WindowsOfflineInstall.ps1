#Requires -Version 7.3
param(
    [Parameter(Mandatory)][string]$Bundle,
    [Parameter(Mandatory)][string]$PublicKeyFile,
    [Parameter(Mandatory)][string]$SignatureFile,
    [Parameter(Mandatory)][string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
$destination = [IO.Path]::TrimEndingDirectorySeparator(
    [IO.Path]::GetFullPath($OutputDirectory, (Get-Location).Path))
$parent = (Get-Item -LiteralPath ([IO.Path]::GetDirectoryName($destination))).FullName
$stage = [IO.Path]::GetFullPath((Join-Path $parent ('.scada-install-' + [Guid]::NewGuid().ToString('N'))))
if (![IO.Path]::GetDirectoryName($stage).Equals($parent, [StringComparison]::OrdinalIgnoreCase) -or
    (Test-Path -LiteralPath $destination)) {
    throw 'The installation output must be a new directory under an existing parent.'
}

New-Item -ItemType Directory -Path $stage | Out-Null
try {
    $verified = Join-Path $stage 'payload'
    & (Join-Path $PSScriptRoot 'Test-OfflineBundleSignature.ps1') -Bundle $Bundle `
        -PublicKeyFile $PublicKeyFile -SignatureFile $SignatureFile -VerifiedDirectory $verified
    foreach ($file in @('manifest.json', 'server/Scada.Server.exe', 'postgresql/bin/postgres.exe',
        'postgresql/bin/initdb.exe', 'postgresql/bin/pg_ctl.exe', 'mediamtx/mediamtx.exe', 'mediamtx/LICENSE')) {
        if (!(Test-Path -LiteralPath (Join-Path $verified $file) -PathType Leaf)) {
            throw "The verified bundle is missing $file."
        }
    }
    [IO.Directory]::Move($verified, $destination)
    Write-Output "Verified SCADA installation files prepared: $destination"
} finally {
    Remove-Item -LiteralPath $stage -Recurse -Force
}
