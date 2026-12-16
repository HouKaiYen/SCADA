#Requires -Version 7.3
$ErrorActionPreference = 'Stop'
$register = Join-Path $PSScriptRoot '../tools/deployment/Register-ScadaService.ps1'
$directory = New-TemporaryFile
Remove-Item -LiteralPath $directory.FullName
$folder = New-Item -Path $directory.FullName -ItemType Directory
$file = New-Item -Path (Join-Path $folder.FullName 'Scada.Server.exe') -ItemType File
try {
    $received = [Collections.Generic.List[string]]::new()
    function Get-Service([string]$Name) {
        if ($Name -eq 'postgresql-test') { [pscustomobject]@{ Name = $Name } }
    }
    function sc.exe {
        $received.AddRange([string[]]$args)
        $global:LASTEXITCODE = 0
    }
    & $register -ServerExecutable $file.FullName -PostgreSqlService postgresql-test -WhatIf
    if ($received.Count) { throw 'Preview registered a service.' }
    & $register -ServerExecutable $file.FullName -PostgreSqlService postgresql-test
    $expected = @('create', 'SCADA', 'binPath=', ('"{0}"' -f $file.FullName),
        'start=', 'auto', 'depend=', 'postgresql-test', 'obj=', 'NT SERVICE\SCADA')
    if (($received -join '|') -cne ($expected -join '|')) { throw 'Unexpected service registration.' }
    Write-Output 'PASS: SCADA automatic service registration contract'
} finally {
    Remove-Item -LiteralPath $file.FullName
    $folder.Delete()
}
