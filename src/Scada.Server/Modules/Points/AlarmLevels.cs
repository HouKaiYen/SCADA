namespace Scada.Server.Modules.Points;

/// <summary>警報等級的唯一對照：名稱、儲存用的優先序與急迫順序。放在下層，點位設定、警報與需量等模組共用。</summary>
internal static class AlarmLevels
{
    public const string Critical = "重大", Normal = "一般", Notice = "提示";

    /// <summary>由急迫到不急迫。</summary>
    public static readonly string[] All = [Critical, Normal, Notice];

    /// <summary>點位警報可用的優先序，與 <see cref="All"/> 的順序相同。</summary>
    public static readonly short[] Priorities = [1, 3, 5];

    /// <summary>等級的優先序；不認得的等級視為提示。</summary>
    public static short PriorityOf(string level) => level switch { Critical => 1, Normal => 3, _ => 5 };

    /// <summary>優先序的等級名稱；1、3、5 以外不是點位警報等級。</summary>
    public static string? NameOf(int priority) => Array.FindIndex(Priorities, value => value == priority) is >= 0 and var index ? All[index] : null;

    /// <summary>急迫順序，0 最急迫；沒有分級視為一般。資料庫查詢另有相同的算式，見 AlarmEntryReader。</summary>
    public static int RankOf(string? level) => level switch { Critical => 0, Notice => 2, _ => 1 };
}
