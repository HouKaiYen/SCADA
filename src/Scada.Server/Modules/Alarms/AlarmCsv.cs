using System.Text;

namespace Scada.Server.Modules.Alarms;

/// <summary>警報匯出用的 CSV 格式（RFC 4180）：含逗號、引號與換行的欄位加引號；開頭為公式字元的文字加單引號，避免試算表當成公式執行。</summary>
internal static class AlarmCsv
{
    public static string Format(IReadOnlyList<string> header, IEnumerable<string[]> rows)
    {
        StringBuilder builder = new();
        builder.Append(string.Join(',', header.Select(Cell))).Append("\r\n");
        foreach (string[] row in rows)
        {
            builder.Append(string.Join(',', row.Select(Cell))).Append("\r\n");
        }

        return builder.ToString();
    }

    internal static string Cell(string value)
    {
        if (value.Length > 0 && value[0] is '=' or '+' or '@' or '\t' or '\r'
            || value.Length > 1 && value[0] == '-' && !double.TryParse(value, out _))
        {
            value = "'" + value;
        }

        return value.IndexOfAny([',', '"', '\r', '\n']) >= 0 ? "\"" + value.Replace("\"", "\"\"", StringComparison.Ordinal) + "\"" : value;
    }
}
