$ErrorActionPreference = 'Stop'
$server = Join-Path (Split-Path -Parent $PSScriptRoot) 'src/Scada.Server'
# 根目錄與模組外的業務類別由 tests/Scada.Server.Tests/Architecture 的架構測試檢查。
# 這裡只留架構測試看不到的語法規則：公開的 HTTP Controller action 用區塊主體。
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

Write-Output 'SCADA server code organization passed.'
