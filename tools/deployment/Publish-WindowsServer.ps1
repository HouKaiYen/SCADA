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
    dotnet publish src/Scada.Tray/Scada.Tray.csproj --configuration Release --runtime win-x64 --self-contained --output (Join-Path $destination 'tray')
    Copy-Item -LiteralPath 'web/node_modules/hls.js/LICENSE' -Destination (Join-Path $destination 'Licenses/HLS.js-LICENSE.txt')
    $webLicenses = [ordered]@{
        'react-router/LICENSE.md' = 'React-Router-LICENSE.txt'
        '@tanstack/react-query/LICENSE' = 'TanStack-Query-LICENSE.txt'
        '@microsoft/signalr/LICENSE.txt' = 'SignalR-LICENSE.txt'
        'openapi-fetch/LICENSE' = 'openapi-fetch-LICENSE.txt'
    }
    foreach ($license in $webLicenses.GetEnumerator()) {
        Copy-Item -LiteralPath (Join-Path 'web/node_modules' $license.Key) -Destination (Join-Path $destination "Licenses/$($license.Value)")
    }

    foreach ($file in @('Scada.Server.exe', 'coreclr.dll', 'Microsoft.Extensions.Hosting.WindowsServices.dll', 'wwwroot/index.html', 'Licenses/BACnet-4.0.0.txt', 'Licenses/HLS.js-LICENSE.txt', 'tray/Scada.Tray.exe') + @($webLicenses.Values | ForEach-Object { "Licenses/$_" })) {
        if (!(Test-Path -LiteralPath (Join-Path $destination $file) -PathType Leaf)) {
            throw "Publish verification failed. Missing $file."
        }
    }
    Write-Output "SCADA Windows server payload verified at $destination"
} finally {
    Pop-Location
}
