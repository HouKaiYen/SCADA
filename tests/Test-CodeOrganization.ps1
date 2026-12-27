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
