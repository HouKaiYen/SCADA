using System.Globalization;
using System.Text.RegularExpressions;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.PointTable;

/// <summary>點表的欄位標題；下載與匯入共用。</summary>
internal static class PointTableColumns
{
    public const string Subsystem = "子系統";
    public const string Page = "頁面";
    public const string Equipment = "設備";
    public const string Name = "點位名稱";
    public const string Module = "模組";
    public const string Address = "位址";
    public const string DataType = "資料型別";
    public const string LowWordFirst = "低字組在前";
    public const string DecimalPlaces = "小數位";
    public const string Multiplier = "倍率";
    public const string Invert = "反向";
    public const string Access = "讀寫";
    public const string Feedback = "實際值點位";
    public const string Unit = "單位";
    public const string OffText = "0 的文字";
    public const string OnText = "1 的文字";
    public const string AlarmCondition = "警報條件";
    public const string AlarmThreshold = "警報值";
    public const string AlarmText = "警報文字";
    public const string AlarmLevel = "警報等級";
    public const string PointId = "點位編號";

    public static readonly IReadOnlyList<string> All =
    [
        Subsystem, Page, Equipment, Name, Module, Address, DataType, LowWordFirst, DecimalPlaces, Multiplier, Invert, Access,
        Feedback, Unit, OffText, OnText, AlarmCondition, AlarmThreshold, AlarmText, AlarmLevel, PointId
    ];
}

/// <summary>匯入的一個問題；Row 為檔案列號，與特定列無關時為 null。</summary>
internal sealed record PointTableProblem(int? Row, string Message);

/// <summary>一個資料列；沒有的欄位視為空白。</summary>
internal sealed record PointTableRow(int Number, IReadOnlyDictionary<string, string> Cells)
{
    public string this[string column] => Cells.GetValueOrDefault(column, "");
}

/// <summary>解析後的點表；有問題時一併列出，不逐一中斷。</summary>
internal sealed record PointTableFile(IReadOnlyList<PointTableRow> Rows, IReadOnlyList<PointTableProblem> Problems)
{
    public const int MaxRows = 2000;

    public static PointTableFile Read(Stream source, string extension)
    {
        SpreadsheetFile.Row[] rows;
        try
        {
            rows = [.. SpreadsheetFile.Read(source, extension, PointTableColumns.All.Count + 5).Take(MaxRows + 2)];
        }
        catch (Exception error) when (SpreadsheetFile.IsUnreadable(error))
        {
            return Unreadable(error is InvalidDataException && error.InnerException is null && !error.Message.All(char.IsAscii)
                ? error.Message
                : "無法讀取檔案，請使用 Excel（.xlsx）或 UTF-8 編碼的 CSV");
        }
        if (rows.Length == 0)
        {
            return Unreadable("點表是空的");
        }

        string[] header = [.. rows[0].Cells.Select(cell => cell.Trim())];
        int width = Array.FindLastIndex(header, name => name.Length > 0) + 1;
        header = header[..width];
        List<PointTableProblem> problems = [.. HeaderProblems(header)];
        if (problems.Count > 0)
        {
            return new PointTableFile([], problems);
        }

        List<PointTableRow> read = [];
        foreach (SpreadsheetFile.Row row in rows.Skip(1).Where(row => row.Cells.Any(cell => !string.IsNullOrWhiteSpace(cell))))
        {
            if (row.Cells.Skip(width).Any(cell => !string.IsNullOrWhiteSpace(cell)))
            {
                problems.Add(new PointTableProblem(row.Number, $"第 {row.Number} 列的欄數比標題多"));
                continue;
            }
            read.Add(new PointTableRow(row.Number, header.Zip(row.Cells).ToDictionary(cell => cell.First, cell => cell.Second.Trim())));
        }
        if (read.Count == 0 && problems.Count == 0)
        {
            problems.Add(new PointTableProblem(null, "點表沒有任何資料列"));
        }
        if (read.Count > MaxRows)
        {
            problems.Add(new PointTableProblem(null, $"點表一次最多 {MaxRows} 列，請分成多個檔案"));
        }
        return new PointTableFile(read, problems);
    }

    private static PointTableFile Unreadable(string message) => new([], [new PointTableProblem(null, message)]);

    private static IEnumerable<PointTableProblem> HeaderProblems(string[] header)
    {
        foreach (string name in header.Where(name => !PointTableColumns.All.Contains(name)).Distinct())
        {
            yield return new PointTableProblem(1, name.Length == 0 ? "標題列中間有空白的欄位" : $"不認得的欄位「{name}」");
        }
        foreach (IGrouping<string, string> repeated in header.Where(PointTableColumns.All.Contains).GroupBy(name => name)
            .Where(group => group.Count() > 1))
        {
            yield return new PointTableProblem(1, $"欄位「{repeated.Key}」重複");
        }
        foreach (string required in new[] { PointTableColumns.Equipment, PointTableColumns.Name }.Except(header))
        {
            yield return new PointTableProblem(1, $"缺少欄位「{required}」");
        }
    }
}

/// <summary>點表中的位址寫法：Modbus 為 40001，BACnet 為 AI-1。</summary>
internal static partial class PointTableAddress
{
    [GeneratedRegex(@"^([A-Za-z]{2,3})[- ]?(\d{1,7})$")]
    private static partial Regex BacnetPattern();

    public static (string Area, int Offset)? Parse(string text, bool bacnet)
    {
        if (!bacnet)
        {
            // Excel 會把 00001 存成數字 1，補回開頭的 0
            return ModbusConfigurationService.Parse(text.All(char.IsAsciiDigit) ? text.PadLeft(5, '0') : text);
        }

        Match match = BacnetPattern().Match(text);
        BacnetObjects.Kind? kind = match.Success
            ? BacnetObjects.Kinds.FirstOrDefault(item => item.Code.Equals(match.Groups[1].Value, StringComparison.OrdinalIgnoreCase))
            : null;
        return kind is not null && int.Parse(match.Groups[2].Value, CultureInfo.InvariantCulture) is var instance
            && instance <= BacnetObjects.MaxInstance ? (kind.Area, instance) : null;
    }
}
