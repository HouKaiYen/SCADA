$ErrorActionPreference = 'Stop'
$server = Join-Path (Split-Path -Parent $PSScriptRoot) 'src/Scada.Server'
# 業務類別的位置與後綴由 tests/Scada.Server.Tests/Architecture 的架構測試（依命名空間）檢查；
# 這裡檢查架構測試看不到的檔案位置與語法規則。
$misplaced = Get-ChildItem -LiteralPath $server -File -Force -Filter '*.cs' |
    Where-Object Name -CNE 'Program.cs'

if ($misplaced) {
    throw ("Move root C# files into their owning Modules/<Feature>/ or infrastructure directory: " +
        ($misplaced.Name -join ', '))
}

$expressionActions = foreach ($file in Get-ChildItem -LiteralPath $server -File -Recurse -Filter '*Controller.cs') {
    $tree = [Microsoft.CodeAnalysis.CSharp.CSharpSyntaxTree]::ParseText([IO.File]::ReadAllText($file.FullName))
    foreach ($node in $tree.GetRoot().DescendantNodes()) {
        if ($node -is [Microsoft.CodeAnalysis.CSharp.Syntax.MethodDeclarationSyntax] -and
            $node.ExpressionBody -and $node.Modifiers.ValueText -ccontains 'public' -and
            $node.Parent.Identifier.ValueText -clike '*Controller' -and
            ($node.AttributeLists.Attributes | Where-Object { $_.Name.ToString() -cmatch '(?:^|\.)(?:Http\w+|Route)(?:Attribute)?$' })) {
            "$($file.Name): $($node.Identifier.ValueText)"
        }
    }
}

if ($expressionActions) {
    throw ("Use a block body for public HTTP Controller actions: " + ($expressionActions -join ', '))
}

# 檔名須讓人直接找到裡面的主要型別（docs/development/code-organization.md「類別命名」）。
# 可用的檔名：檔內某個最上層型別的名稱、介面去掉 I 的名稱（介面與唯一實作同檔）、
# partial 類別的「型別.用途」，以及集中放輸入輸出型別的 *Contracts。
# 以下是訂規則前就有的合併檔，只減不增；新檔案不可加入。
$groupedFiles = @(
    'ControlCommands.cs'
    'DemandSheddingRuntime.cs'
    'DemandSheddingRuntimeConfiguration.cs'
    'MeterSettings.cs'
    'MeterSettingsConfiguration.cs'
    'PushOnlyScreenResolvers.cs'
    'RoleGrantConfigurations.cs'
)
$repository = Split-Path -Parent $PSScriptRoot
$namedSources = 'src', 'tests' | ForEach-Object { Get-ChildItem -LiteralPath (Join-Path $repository $_) -File -Recurse -Filter '*.cs' } |
    Where-Object { $_.FullName -notmatch '[\\/](bin|obj|Migrations)[\\/]' -and $_.Name -cnotin $groupedFiles }

$misnamed = foreach ($file in $namedSources) {
    $root = [Microsoft.CodeAnalysis.CSharp.CSharpSyntaxTree]::ParseText([IO.File]::ReadAllText($file.FullName)).GetRoot()
    $types = @($root.DescendantNodes() | Where-Object {
            ($_ -is [Microsoft.CodeAnalysis.CSharp.Syntax.BaseTypeDeclarationSyntax] -or
            $_ -is [Microsoft.CodeAnalysis.CSharp.Syntax.DelegateDeclarationSyntax]) -and
            $_.Parent -isnot [Microsoft.CodeAnalysis.CSharp.Syntax.BaseTypeDeclarationSyntax]
        } | ForEach-Object { $_.Identifier.ValueText })
    $primary = $file.BaseName.Split('.')[0]
    if ($types -and $types -cnotcontains $primary -and $types -cnotcontains "I$primary" -and
        $file.BaseName -cnotmatch '^[A-Z][A-Za-z0-9]*Contracts$') {
        "$([IO.Path]::GetRelativePath($repository, $file.FullName)) ($($types[0]))"
    }
}
if ($misnamed) {
    throw ("Name C# files after their main type: " + ($misnamed -join ', '))
}

# 檔案堆在同一層或單一檔案過長時不易看出職責，須依業務用途分到子資料夾或依職責分檔。
$maxFilesPerDirectory = 15
$maxLinesPerFile = 400
$modules = Join-Path $server 'Modules'
$sources = Get-ChildItem -LiteralPath $modules -File -Recurse -Filter '*.cs'

$crowded = $sources | Where-Object { $_.Directory.Name -cne 'Data' } | Group-Object DirectoryName |
    Where-Object Count -GT $maxFilesPerDirectory |
    ForEach-Object { "$([IO.Path]::GetRelativePath($modules, $_.Name)): $($_.Count)" }
if ($crowded) {
    throw ("Group files into business subdirectories (at most $maxFilesPerDirectory per directory): " + ($crowded -join ', '))
}

$long = $sources | ForEach-Object {
    $lines = [IO.File]::ReadAllLines($_.FullName).Length
    if ($lines -gt $maxLinesPerFile) { "$([IO.Path]::GetRelativePath($modules, $_.FullName)): $lines" }
}
if ($long) {
    throw ("Split files by responsibility (at most $maxLinesPerFile lines): " + ($long -join ', '))
}

Write-Output 'SCADA server code organization passed.'
