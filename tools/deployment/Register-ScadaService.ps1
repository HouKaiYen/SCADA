#Requires -Version 7.3
[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory)][string]$ServerExecutable,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9_.-]+$')][string]$PostgreSqlService
)

$ErrorActionPreference = 'Stop'
$file = Get-Item -LiteralPath $ServerExecutable
if ($file -isnot [IO.FileInfo] -or $file.Name -ine 'Scada.Server.exe' -or
    ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Select the published Scada.Server.exe.'
}
if (!(Get-Service -Name $PostgreSqlService -ErrorAction SilentlyContinue)) {
    throw "PostgreSQL service does not exist: $PostgreSqlService"
}
if (Get-Service -Name SCADA -ErrorAction SilentlyContinue) {
    throw 'The SCADA service already exists.'
}
if ($PSCmdlet.ShouldProcess('SCADA', 'Register the automatic Windows service')) {
    $PSNativeCommandArgumentPassing = 'Standard'
    sc.exe create SCADA binPath= ('"{0}"' -f $file.FullName) start= auto depend= $PostgreSqlService obj= 'NT SERVICE\SCADA'
    if ($LASTEXITCODE -ne 0) { throw "SCADA service registration failed ($LASTEXITCODE)." }
}
