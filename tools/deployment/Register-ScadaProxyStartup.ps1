#Requires -Version 7.2
[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory)][string]$CaddyExecutable,
    [Parameter(Mandatory)][string]$ConfigFile,
    [Parameter(Mandatory)][string]$EnvironmentFile,
    [ValidatePattern('^[A-Za-z0-9 _-]{1,64}$')][string]$TaskName = 'SCADA HTTPS Proxy'
)

$ErrorActionPreference = 'Stop'
$executable = Get-Item -LiteralPath $CaddyExecutable
$config = Get-Item -LiteralPath $ConfigFile
$settingsFile = Get-Item -LiteralPath $EnvironmentFile
foreach ($item in $executable, $config, $settingsFile) {
    if ($item -isnot [IO.FileInfo] -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Caddy executable, configuration and environment paths must name regular files.'
    }
}

Push-Location -LiteralPath $config.DirectoryName
try {
    & $executable.FullName validate --config $config.FullName --adapter caddyfile --envfile $settingsFile.FullName *> $null
    if ($LASTEXITCODE -ne 0) {
        throw 'Caddy could not validate its configuration and environment files.'
    }
} finally { Pop-Location }

if (!$PSCmdlet.ShouldProcess("\$TaskName", 'Register a Windows startup task for the SCADA HTTPS proxy')) {
    return
}

$arguments = 'run --config "{0}" --adapter caddyfile --envfile "{1}"' -f $config.FullName, $settingsFile.FullName
$action = New-ScheduledTaskAction -Execute $executable.FullName -Argument $arguments -WorkingDirectory $config.DirectoryName
$trigger = New-ScheduledTaskTrigger -AtStartup
$serviceSid = [Security.Principal.SecurityIdentifier]::new('S-1-5-19')
$serviceAccount = $serviceSid.Translate([Security.Principal.NTAccount]).Value
$principal = New-ScheduledTaskPrincipal -UserId $serviceAccount -LogonType ServiceAccount -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 `
    -RestartInterval ([TimeSpan]::FromMinutes(1)) -StartWhenAvailable -MultipleInstances IgnoreNew `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $TaskName -TaskPath '\' -Action $action -Trigger $trigger -Principal $principal `
    -Settings $settings -Description 'Starts the SCADA HTTPS reverse proxy at Windows startup.' | Out-Null
Write-Output "SCADA HTTPS proxy startup task registered: $TaskName"
