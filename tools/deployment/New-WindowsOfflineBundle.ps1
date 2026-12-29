param(
    [Parameter(Mandatory)][string]$ServerDirectory,
    [Parameter(Mandatory)][string]$PostgreSqlDirectory,
    [Parameter(Mandatory)][string]$MediaMtxDirectory,
    [Parameter(Mandatory)][string]$OutputFile
)

$ErrorActionPreference = 'Stop'

function Resolve-PayloadRoot([string]$Path, [string[]]$RequiredFiles) {
    $root = (Get-Item -LiteralPath $Path).FullName
    foreach ($required in $RequiredFiles) {
        if (!(Test-Path -LiteralPath (Join-Path $root $required) -PathType Leaf)) {
            throw "Missing required payload file: $required"
        }
    }
    return $root
}

$server = Resolve-PayloadRoot $ServerDirectory @(
    'Scada.Server.exe', 'coreclr.dll', 'Microsoft.Extensions.Hosting.WindowsServices.dll',
    'wwwroot/index.html', 'Licenses/BACnet-4.0.0.txt', 'Licenses/HLS.js-LICENSE.txt',
    'Licenses/React-Router-LICENSE.txt', 'Licenses/TanStack-Query-LICENSE.txt', 'Licenses/SignalR-LICENSE.txt',
    'Licenses/openapi-fetch-LICENSE.txt'
)
$postgres = Resolve-PayloadRoot $PostgreSqlDirectory @(
    'bin/postgres.exe', 'bin/initdb.exe', 'bin/pg_ctl.exe', 'share/postgres.bki', 'share/pg_hba.conf.sample'
)
$mediaMtx = Resolve-PayloadRoot $MediaMtxDirectory @('mediamtx.exe', 'LICENSE')
$mediaTemplate = Get-Item -LiteralPath (Join-Path $PSScriptRoot 'mediamtx.template.yml')
$payloads = @(
    @{ Name = 'server'; Root = $server }
    @{ Name = 'postgresql'; Root = $postgres }
    @{ Name = 'mediamtx'; Root = $mediaMtx; Files = @('mediamtx.exe', 'LICENSE') }
    @{ Name = 'mediamtx'; Root = $mediaTemplate.DirectoryName; Files = @($mediaTemplate.Name) }
)
$destination = [IO.Path]::GetFullPath($OutputFile, (Get-Location).Path)
if (![IO.Path]::GetExtension($destination).Equals('.zip', [StringComparison]::OrdinalIgnoreCase)) {
    throw 'The offline bundle must have a .zip extension.'
}
if (Test-Path -LiteralPath $destination) {
    throw 'The offline bundle output path must be new.'
}
foreach ($root in $server, $postgres, $mediaMtx) {
    $prefix = [IO.Path]::TrimEndingDirectorySeparator($root) + [IO.Path]::DirectorySeparatorChar
    if ($destination.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Bundle output must be outside the input directories.'
    }
}

$temporary = $destination + '.' + [Guid]::NewGuid().ToString('N') + '.tmp'
$manifest = [Collections.Generic.List[object]]::new()
try {
    $stream = [IO.File]::Open($temporary, [IO.FileMode]::CreateNew)
    try {
        $archive = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create, $true)
        try {
            foreach ($payload in $payloads) {
                $files = if ($payload.ContainsKey('Files')) {
                    foreach ($relativePath in $payload.Files) {
                        Get-Item -LiteralPath (Join-Path $payload.Root $relativePath)
                    }
                } else {
                    Get-ChildItem -LiteralPath $payload.Root -File -Recurse -Force | Sort-Object FullName
                }
                foreach ($file in $files) {
                    if ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                        throw "Payload contains a linked file: $($file.Name)"
                    }
                    $relative = [IO.Path]::GetRelativePath($payload.Root, $file.FullName).Replace('\', '/')
                    $entryPath = $payload.Name + '/' + $relative
                    $entry = $archive.CreateEntry($entryPath, [IO.Compression.CompressionLevel]::Optimal)
                    $source = [IO.File]::OpenRead($file.FullName)
                    try {
                        $hash = [Security.Cryptography.SHA256]::HashData($source)
                        $source.Position = 0
                        $target = $entry.Open()
                        try { $source.CopyTo($target) } finally { $target.Dispose() }
                        $manifest.Add(@{
                            path = $entryPath
                            size = $source.Length
                            sha256 = [Convert]::ToHexString($hash).ToLowerInvariant()
                        })
                    } finally { $source.Dispose() }
                }
            }
            $writer = [IO.StreamWriter]::new($archive.CreateEntry('manifest.json').Open())
            try { $writer.Write((@{ version = 1; files = $manifest } | ConvertTo-Json -Depth 4)) }
            finally { $writer.Dispose() }
        } finally { $archive.Dispose() }
    } finally { $stream.Dispose() }

    [IO.File]::Move($temporary, $destination)
    Write-Output "Offline installer payload bundle created: $destination"
} finally {
    if (Test-Path -LiteralPath $temporary -PathType Leaf) {
        Remove-Item -LiteralPath $temporary
    }
}
