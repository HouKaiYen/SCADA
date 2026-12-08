$ErrorActionPreference = 'Stop'
$server = Join-Path (Split-Path -Parent $PSScriptRoot) 'src/Scada.Server'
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

Write-Output 'SCADA server code organization passed.'
