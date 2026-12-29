$ErrorActionPreference = 'Stop'
$repo = Join-Path ([IO.Path]::GetTempPath()) ("scada-hooks-" + [Guid]::NewGuid().ToString('N'))
$hooks = Join-Path (Split-Path $PSScriptRoot) '.githooks'
git init -q $repo
git -C $repo config core.hooksPath $hooks
git -C $repo config user.name 'SCADA Test'
git -C $repo config user.email 'scada-test@example.invalid'
git -C $repo config commit.gpgsign false
$before = git -C $repo ls-files --stage
git -C $repo commit --allow-empty -m 'invalid title'
if ($LASTEXITCODE -eq 0) { throw 'Invalid message passed' }

$pattern = '-----BEGIN ' + 'PRIVATE KEY-----'
[IO.File]::WriteAllText((Join-Path $repo 'fixture.txt'), $pattern + "`n")
git -C $repo add fixture.txt
$before = git -C $repo ls-files --stage
[IO.File]::WriteAllText((Join-Path $repo 'fixture.txt'), "clean working copy`n")
git -C $repo commit -m 'test(hooks): reject staged fixture'
if ($LASTEXITCODE -eq 0) { throw 'Staged secret passed' }
if ((git -C $repo ls-files --stage) -ne $before) { throw 'Index changed' }

git -C $repo add fixture.txt
$subject = 'test(hooks): 驗證繁體中文提交訊息'
$body = '確認 Git 能完整保存繁體中文摘要與正文。'
git -C $repo commit -q -m $subject -m $body
if ($LASTEXITCODE -ne 0) { throw 'Clean commit rejected' }
$actualSubject = git -C $repo log -1 --encoding=UTF-8 --format=%s
if ($LASTEXITCODE -ne 0 -or $actualSubject -cne $subject) { throw 'Commit subject changed' }
$actualBody = git -C $repo log -1 --encoding=UTF-8 --format=%b
if ($LASTEXITCODE -ne 0 -or ($actualBody -join "`n").TrimEnd() -cne $body) { throw 'Commit body changed' }

Write-Output "Git hook scenarios passed in $repo"
