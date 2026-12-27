using Scada.Server.Modules.Equipment.PointSettings;
using System.Globalization;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Decoding;
using Columns = Scada.Server.Modules.Acquisition.PointTable.PointTableColumns;

namespace Scada.Server.Modules.Acquisition.PointTable;

/// <summary>
/// 點位設定與點表文字的互相轉換。空白與「（進階）」代表不修改；點表沒有的設定（代碼對照、位元組合、按鈕控制等）維持原樣。
/// 位址與實際值點位需要對照其他資料，由 <see cref="PointTableService"/> 處理。
/// </summary>
internal static class PointTableMapping
{
    /// <summary>點表無法表示的設定，匯入時維持原樣。</summary>
    public const string Advanced = "（進階）";
    public const string None = "無";
    private const string Bit = "位元";
    private const string Number = "數值";
    private const string Yes = "是";
    private const string No = "否";
    private const string Controllable = "可控制";
    private const string ReadOnly = "唯讀";
    private const short DefaultLevel = 3;

    private static readonly Dictionary<string, string> Conditions = new()
    {
        ["on"] = "1 時",
        ["off"] = "0 時",
        ["above"] = "高於",
        ["below"] = "低於"
    };

    private static readonly Dictionary<short, string> Levels = new() { [1] = "重大", [3] = "一般", [5] = "提示" };

    public static Dictionary<string, string> Describe(PointInput point)
    {
        DecodeInput decode = point.Decode!;
        bool numeric = decode.Mode == "registers";
        AlarmInput? alarm = point.Alarm;
        return new Dictionary<string, string>
        {
            [Columns.Name] = point.Name ?? "",
            [Columns.DataType] = TypeOf(decode),
            [Columns.LowWordFirst] = numeric && IsWide(decode) ? YesNo(decode.LowWordFirst) : "",
            [Columns.DecimalPlaces] = numeric && decode.DecimalPlacesSourceId is null ? Text(decode.DecimalPlaces) : "",
            [Columns.Multiplier] = numeric && decode.MultiplierSourceId is null ? Text(decode.Multiplier) : "",
            [Columns.Invert] = decode.Mode is "direct" or "registerBit" ? YesNo(decode.Invert) : "",
            [Columns.Access] = point.Writable ? Controllable : ReadOnly,
            [Columns.Unit] = point.Unit ?? "",
            [Columns.OffText] = point.OffText ?? "",
            [Columns.OnText] = point.OnText ?? "",
            [Columns.AlarmCondition] = alarm is not { Enabled: true } ? None : Conditions.GetValueOrDefault(alarm.Condition ?? "", Advanced),
            [Columns.AlarmThreshold] = alarm is { Enabled: true, Threshold: { } threshold } ? threshold.ToString("G29", CultureInfo.InvariantCulture) : "",
            [Columns.AlarmText] = alarm is { Enabled: true } ? alarm.Text ?? "" : "",
            [Columns.AlarmLevel] = alarm is { Enabled: true, Level: { } level } ? Levels.GetValueOrDefault(level, "") : "",
            [Columns.PointId] = point.Id?.ToString() ?? ""
        };
    }

    /// <param name="current">既有點位；null 為新增，此時 <paramref name="area"/> 必須有值。</param>
    /// <param name="problem">回報這一列的問題；回報後結果不會被採用，但仍繼續檢查其餘欄位。</param>
    public static PointInput Apply(PointTableRow row, PointInput? current, string? area, Action<string> problem)
    {
        string name = row[Columns.Name];
        DecodeInput decode = Numbers(row, TypeFrom(row[Columns.DataType], current?.Decode, area, problem), problem);
        if (Flag(row, Columns.Invert, problem) is { } invert && invert != decode.Invert)
        {
            decode = decode with { Invert = invert };
        }

        PointInput point = (current ?? new PointInput(Guid.NewGuid(), name, null, null)) with
        {
            Name = name.Length == 0 ? current?.Name : name,
            Decode = decode,
            Unit = Keep(row[Columns.Unit], current?.Unit),
            OffText = Keep(row[Columns.OffText], current?.OffText),
            OnText = Keep(row[Columns.OnText], current?.OnText)
        };
        point = row[Columns.Access] switch
        {
            "" => point,
            Controllable => point with { Writable = true },
            ReadOnly => point.Writable
                ? point with { Writable = false, Pulse = false, FeedbackPointId = null, FeedbackTimeoutMs = null }
                : point,
            _ => Reject(point, $"讀寫只能填「{ReadOnly}」或「{Controllable}」", problem)
        };
        return point with { Alarm = AlarmFrom(row, current?.Alarm, problem) };
    }

    /// <summary>兩份設定不同的部分，以點表的欄位名稱表示。</summary>
    public static string[] Differences(PointInput before, PointInput after)
    {
        Dictionary<string, string> old = Describe(before), now = Describe(after);
        List<string> changed = [.. Columns.All.Where(column => old.GetValueOrDefault(column) != now.GetValueOrDefault(column))];
        if (before.AddressId != after.AddressId)
        {
            changed.Add(Columns.Address);
        }
        if (before.FeedbackPointId != after.FeedbackPointId)
        {
            changed.Add(Columns.Feedback);
        }
        return [.. Columns.All.Where(changed.Contains)];
    }

    private static string TypeOf(DecodeInput decode) => decode.Mode switch
    {
        "direct" => Bit,
        "registerBit" => $"{Bit} {decode.Bit}",
        "registers" => decode.Format ?? "",
        "analog" => Number,
        _ => Advanced
    };

    private static DecodeInput TypeFrom(string text, DecodeInput? current, string? area, Action<string> problem)
    {
        if (current is not null && (text is "" or Advanced || text == TypeOf(current)))
        {
            return current;
        }
        if (text is "")
        {
            return DefaultFor(area, problem);
        }
        if (text == Bit)
        {
            return new DecodeInput("direct");
        }
        if (text == Number)
        {
            return new DecodeInput("analog");
        }
        if (text.StartsWith(Bit, StringComparison.Ordinal)
            && int.TryParse(text.AsSpan(Bit.Length), NumberStyles.AllowLeadingWhite, CultureInfo.InvariantCulture, out int bit) && bit is >= 0 and <= 15)
        {
            return new DecodeInput("registerBit", bit);
        }
        if (Enum.TryParse(text, ignoreCase: true, out RegisterFormat format) && Enum.IsDefined(format) && !char.IsAsciiDigit(text[0]))
        {
            string wanted = format.ToString().ToLowerInvariant();
            return current?.Mode == "registers" ? current with { Format = wanted } : new DecodeInput("registers", Format: wanted);
        }

        problem($"資料型別「{text}」不正確，可填：{Bit}、{Bit} 0–15、{Number}（BACnet）、"
            + string.Join('、', Enum.GetNames<RegisterFormat>().Select(item => item.ToLowerInvariant())));
        return current ?? new DecodeInput("direct");
    }

    private static DecodeInput DefaultFor(string? area, Action<string> problem)
    {
        if (area is "holdingRegister" or "inputRegister")
        {
            return new DecodeInput("registers", Format: "uint16");
        }
        if (area is not null && BacnetObjects.IsMultiState(area))
        {
            problem("多狀態物件要設定各狀態的文字，請在畫面上新增");
        }
        return new DecodeInput(area?.StartsWith("analog", StringComparison.Ordinal) == true ? "analog" : "direct");
    }

    private static DecodeInput Numbers(PointTableRow row, DecodeInput decode, Action<string> problem)
    {
        if (Flag(row, Columns.LowWordFirst, problem) is { } low && low != decode.LowWordFirst)
        {
            decode = decode with { LowWordFirst = low };
        }
        if (row[Columns.DecimalPlaces] is { Length: > 0 } places)
        {
            if (int.TryParse(places, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out int value))
            {
                decode = decode with { DecimalPlaces = value, DecimalPlacesSourceId = null };
            }
            else
            {
                problem("小數位須為整數");
            }
        }
        if (row[Columns.Multiplier] is { Length: > 0 } multiplier)
        {
            if (double.TryParse(multiplier, NumberStyles.Float, CultureInfo.InvariantCulture, out double value) && double.IsFinite(value))
            {
                decode = decode with { Multiplier = value, MultiplierSourceId = null };
            }
            else
            {
                problem("倍率須為數字");
            }
        }
        return decode;
    }

    private static AlarmInput? AlarmFrom(PointTableRow row, AlarmInput? current, Action<string> problem)
    {
        string wanted = row[Columns.AlarmCondition], threshold = row[Columns.AlarmThreshold], text = row[Columns.AlarmText],
            level = row[Columns.AlarmLevel];
        if (wanted == None)
        {
            return current is null ? null : current with { Enabled = false };
        }

        bool filled = threshold.Length + text.Length + level.Length > 0;
        string? condition = wanted is "" or Advanced
            ? current is { Enabled: true } ? current.Condition : null
            : Conditions.FirstOrDefault(item => item.Value == wanted || item.Value.Replace(" ", "", StringComparison.Ordinal) == wanted).Key;
        if (condition is null)
        {
            if (wanted is not ("" or Advanced))
            {
                problem($"警報條件只能填「{string.Join("」「", Conditions.Values)}」或「{None}」");
            }
            else if (filled)
            {
                problem("填了警報設定，但沒有警報條件");
            }
            return current;
        }

        decimal? limit = null;
        if (condition is "above" or "below")
        {
            if (threshold.Length == 0)
            {
                limit = current?.Threshold;
            }
            else if (decimal.TryParse(threshold, NumberStyles.Float, CultureInfo.InvariantCulture, out decimal value))
            {
                limit = value;
            }
            if (limit is null)
            {
                problem("警報條件為高於或低於時，警報值須為數字");
            }
        }
        else if (threshold.Length > 0)
        {
            problem("警報值只用於高於或低於");
        }

        short? severity = level.Length == 0 ? current?.Level ?? DefaultLevel
            : Levels.FirstOrDefault(item => item.Value == level) is { Value: not null } known ? known.Key : null;
        if (severity is null)
        {
            problem($"警報等級只能填「{string.Join("」「", Levels.Values)}」");
        }
        string message = Keep(text, current?.Text) is { Length: > 0 } given || condition == "code"
            ? Keep(text, current?.Text) ?? ""
            : $"{row[Columns.Equipment]} {row[Columns.Name]}";
        return (current ?? new AlarmInput(true, condition, limit, message, severity)) with
        {
            Enabled = true,
            Condition = condition,
            Threshold = limit,
            Text = message,
            Level = severity
        };
    }

    private static bool? Flag(PointTableRow row, string column, Action<string> problem)
    {
        switch (row[column])
        {
            case "":
                return null;
            case Yes:
                return true;
            case No:
                return false;
            default:
                problem($"{column}只能填「{Yes}」或「{No}」");
                return null;
        }
    }

    private static PointInput Reject(PointInput point, string message, Action<string> problem)
    {
        problem(message);
        return point;
    }

    private static bool IsWide(DecodeInput decode) =>
        Enum.TryParse(decode.Format, ignoreCase: true, out RegisterFormat format) && EquipmentPointPlanner.WordCount(format) > 1;

    private static string? Keep(string text, string? current) => text.Length == 0 ? current : text;
    private static string YesNo(bool value) => value ? Yes : No;
    private static string Text(int value) => value.ToString(CultureInfo.InvariantCulture);
    private static string Text(double value) => value.ToString("R", CultureInfo.InvariantCulture);
}
