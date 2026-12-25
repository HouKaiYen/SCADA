namespace Scada.Server.Modules.HistoryRetention;

/// <summary>歷史讀值的保存年數；尚未設定時使用預設值。</summary>
internal sealed class HistoryRetentionSettings
{
    public const int SingleId = 1;
    public const int MinYears = 1;
    public const int MaxYears = 20;
    public const int DefaultYears = 3;

    public int Id { get; init; } = SingleId;
    public int PointYears { get; set; } = DefaultYears;

    /// <summary>能源管理設備（電表與水表）的點位。</summary>
    public int EnergyYears { get; set; } = DefaultYears;
    public int Revision { get; set; }
}
