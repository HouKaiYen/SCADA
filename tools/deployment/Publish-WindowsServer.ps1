param(
    [Parameter(Mandatory)]
    [string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$destination = [IO.Path]::GetFullPath($OutputDirectory, (Get-Location).Path)
if (Test-Path -LiteralPath $destination) {
    throw 'The publish output path must be new.'
}

Push-Location $root
try {
    npm --prefix web ci
    npm --prefix web run build
    dotnet publish src/Scada.Server/Scada.Server.csproj --configuration Release --runtime win-x64 --self-contained --output $destination

    foreach ($file in 'Scada.Server.exe', 'coreclr.dll', 'Microsoft.Extensions.Hosting.WindowsServices.dll', 'wwwroot/index.html', 'Licenses/BACnet-4.0.0.txt') {
        if (!(Test-Path -LiteralPath (Join-Path $destination $file) -PathType Leaf)) {
            throw "Publish verification failed. Missing $file."
        }
    }
    Write-Output "SCADA Windows server payload verified at $destination"
} finally {
    Pop-Location
}
