param([string]$BaseUrl = 'http://127.0.0.1:5080')

$ErrorActionPreference = 'Stop'
$health = Invoke-RestMethod "$BaseUrl/api/health" -TimeoutSec 5
if ($health.database -ne 'ready') {
    throw 'Expected PostgreSQL to be initialized and ready.'
}

$page = Invoke-WebRequest $BaseUrl -TimeoutSec 5
if ($page.Content -notmatch '<div id="root"></div>' -or $page.Content -notmatch '/assets/[^"]+\.js') {
    throw 'Expected the server to deliver the built React entry point.'
}

Write-Output 'Bootstrap scenario passed.'
