#Requires -Version 7.3
#Requires -RunAsAdministrator
[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory)][string]$Bundle,
    [Parameter(Mandatory)][string]$PublicKeyFile,
    [Parameter(Mandatory)][string]$SignatureFile,
    [Parameter(Mandatory)][string]$InstallDirectory,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9_.-]+$')][string]$PostgreSqlService
)

$ErrorActionPreference = 'Stop'
if (!(Get-Service -Name $PostgreSqlService -ErrorAction SilentlyContinue)) {
    throw "PostgreSQL service does not exist: $PostgreSqlService"
}
if (Get-Service -Name SCADA -ErrorAction SilentlyContinue) {
    throw 'The SCADA service already exists.'
}

$destination = [IO.Path]::GetFullPath($InstallDirectory, (Get-Location).Path)
if ($PSCmdlet.ShouldProcess($destination, 'Verify and install SCADA files and register the automatic service')) {
    & (Join-Path $PSScriptRoot 'Prepare-WindowsOfflineInstall.ps1') -Bundle $Bundle `
        -PublicKeyFile $PublicKeyFile -SignatureFile $SignatureFile -OutputDirectory $destination

    & (Join-Path $PSScriptRoot 'Register-ScadaService.ps1') `
        -ServerExecutable (Join-Path $destination 'server/Scada.Server.exe') -PostgreSqlService $PostgreSqlService
}
