namespace Scada.Server.Modules.Screens.Diagnostics;

/// <summary>② 位址原始值的診斷訂閱：<c>diagnostic:{模組識別碼}[,{模組識別碼}…]</c>，一次最多 4 個模組。</summary>
internal static class DiagnosticScreen
{
    internal const int MaxModules = 4;

    private const string Prefix = "diagnostic:";

    public static bool IsDiagnostic(string screen) => screen.StartsWith(Prefix, StringComparison.Ordinal);

    /// <summary>取出訂閱的模組（去除重複）；格式不符、沒有模組或超過上限時回傳 null。</summary>
    public static IReadOnlyList<Guid>? Modules(string? screen)
    {
        if (screen is null || !IsDiagnostic(screen))
        {
            return null;
        }

        List<Guid> modules = [];
        foreach (string part in screen[Prefix.Length..].Split(','))
        {
            if (!Guid.TryParse(part, out Guid module))
            {
                return null;
            }

            if (!modules.Contains(module))
            {
                modules.Add(module);
            }
        }

        return modules.Count <= MaxModules ? modules : null;
    }
}
