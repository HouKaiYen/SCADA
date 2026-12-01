$ErrorActionPreference = 'Stop'
$server = Join-Path (Split-Path -Parent $PSScriptRoot) 'src/Scada.Server'
$misplaced = Get-ChildItem -LiteralPath $server -File -Force -Filter '*.cs' |
    Where-Object Name -CNE 'Program.cs'

if ($misplaced) {
    throw ("Move root C# files into their owning Modules/<Feature>/ or infrastructure directory: " +
        ($misplaced.Name -join ', '))
}

Write-Output 'SCADA server code organization passed.'
