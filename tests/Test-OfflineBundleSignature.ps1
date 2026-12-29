$ErrorActionPreference = 'Stop'
$tools = Join-Path (Split-Path -Parent $PSScriptRoot) 'tools/deployment'
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('scada-bundle-signature-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scratch | Out-Null

function Expect-Rejection([scriptblock]$Action, [string]$Message) {
    try {
        & $Action
    } catch {
        if ($_.Exception.Message -like $Message) { return }
        throw
    }
    throw "Expected rejection matching: $Message"
}

$bundle = Join-Path $scratch 'offline.zip'
$content = Join-Path $scratch 'fixture.txt'
$private = Join-Path $scratch 'release-private.pem'
$public = Join-Path $scratch 'release-public.pem'
$other = Join-Path $scratch 'other-public.pem'
$signature = Join-Path $scratch 'offline.zip.sig'
$verified = Join-Path $scratch 'verified'
$rejected = Join-Path $scratch 'rejected'
$prepare = Join-Path $tools 'Prepare-WindowsOfflineInstall.ps1'
$prepared = Join-Path $scratch 'prepared'
$payloadFiles = @('manifest.json', 'server/Scada.Server.exe', 'postgresql/bin/postgres.exe',
    'postgresql/bin/initdb.exe', 'postgresql/bin/pg_ctl.exe', 'mediamtx/mediamtx.exe', 'mediamtx/LICENSE')
$rsa = [Security.Cryptography.RSA]::Create(3072)
$otherRsa = [Security.Cryptography.RSA]::Create(3072)
try {
    [IO.File]::WriteAllText($content, 'SCADA offline bundle test')
    Compress-Archive -LiteralPath $content -DestinationPath $bundle
    $zip = [IO.Compression.ZipFile]::Open($bundle, [IO.Compression.ZipArchiveMode]::Update)
    try {
        foreach ($entry in $payloadFiles) { $null = $zip.CreateEntry($entry) }
    } finally { $zip.Dispose() }
    [IO.File]::WriteAllText($private, $rsa.ExportPkcs8PrivateKeyPem())
    [IO.File]::WriteAllText($public, $rsa.ExportSubjectPublicKeyInfoPem())
    [IO.File]::WriteAllText($other, $otherRsa.ExportSubjectPublicKeyInfoPem())
    & (Join-Path $tools 'New-OfflineBundleSignature.ps1') -Bundle $bundle -PrivateKeyFile $private -SignatureFile $signature
    $verify = Join-Path $tools 'Test-OfflineBundleSignature.ps1'
    & $verify -Bundle $bundle -PublicKeyFile $public -SignatureFile $signature -VerifiedDirectory $verified
    if ([IO.File]::ReadAllText((Join-Path $verified 'fixture.txt')) -ne 'SCADA offline bundle test') {
        throw 'Verified payload did not match the original.'
    }
    Expect-Rejection {
        & $verify -Bundle $bundle -PublicKeyFile $other -SignatureFile $signature
    } '*signature is invalid*'
    & $prepare -Bundle $bundle -PublicKeyFile $public -SignatureFile $signature -OutputDirectory $prepared
    if (!(Test-Path -LiteralPath (Join-Path $prepared 'server/Scada.Server.exe') -PathType Leaf)) {
        throw 'The signed installation payload was not prepared.'
    }

    $stream = [IO.File]::OpenWrite($bundle)
    try {
        $stream.Position = $stream.Length - 1
        $stream.WriteByte(1)
    } finally { $stream.Dispose() }
    Expect-Rejection {
        & $verify -Bundle $bundle -PublicKeyFile $public -SignatureFile $signature -VerifiedDirectory $rejected
    } '*signature is invalid*'
    Expect-Rejection {
        & $prepare -Bundle $bundle -PublicKeyFile $public -SignatureFile $signature -OutputDirectory $rejected
    } '*signature is invalid*'
    if (Test-Path -LiteralPath $rejected) { throw 'Tampered payload must not be staged.' }
    Write-Output 'PASS: windows-deployment / valid detached offline signature, wrong key and altered bundle'
} finally {
    $rsa.Dispose()
    $otherRsa.Dispose()
    foreach ($path in $bundle, $content, $private, $public, $other, $signature) {
        if (Test-Path -LiteralPath $path -PathType Leaf) { Remove-Item -LiteralPath $path }
    }
    $scratchRoot = [IO.Path]::GetFullPath($scratch)
    foreach ($path in $verified, $prepared) {
        if (Test-Path -LiteralPath $path) {
            $resolved = (Resolve-Path -LiteralPath $path).Path
            if ([IO.Path]::GetDirectoryName($resolved) -ne $scratchRoot) { throw 'Unexpected test output path.' }
            Remove-Item -LiteralPath $resolved -Recurse -Force
        }
    }
    Remove-Item -LiteralPath $scratch
}
