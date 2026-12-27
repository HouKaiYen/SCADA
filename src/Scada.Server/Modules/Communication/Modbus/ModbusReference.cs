using System.Globalization;
using System.Text.RegularExpressions;

namespace Scada.Server.Modules.Communication.Modbus;

/// <summary>Modbus 慣用的參考位址寫法：Coil 00001、Discrete Input 10001、Input Register 30001、Holding Register 40001。</summary>
internal static partial class ModbusReference
{
    public static readonly string[] Areas = ["coil", "discreteInput", "inputRegister", "holdingRegister"];

    private static readonly char[] AreaPrefixes = ['0', '1', '3', '4'];

    [GeneratedRegex("^[0134](\\d{4}|\\d{5})$")]
    private static partial Regex ReferencePattern();

    /// <summary>解析 5 或 6 碼參考位址：首碼 0／1／3／4 決定區段，其後為自 1 起算的位址。</summary>
    public static (string Area, int Offset)? Parse(string text)
    {
        if (!ReferencePattern().IsMatch(text))
        {
            return null;
        }

        int number = int.Parse(text.AsSpan(1), CultureInfo.InvariantCulture);
        return number is >= 1 and <= 65536 ? (Areas[Array.IndexOf(AreaPrefixes, text[0])], number - 1) : null;
    }

    public static string Format(string area, int offset)
    {
        int number = offset + 1;
        return AreaPrefixes[Array.IndexOf(Areas, area)] + number.ToString(number > 9999 ? "D5" : "D4", CultureInfo.InvariantCulture);
    }
}
