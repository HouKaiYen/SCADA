namespace Scada.Server.Modules.DataImport;

/// <summary>工程人員製作或匯入的設備設定檔：一種型號的點位表與迴路規則；內建的設定檔在網頁程式內。</summary>
internal sealed class DeviceTemplate
{
    public Guid Id { get; init; }
    public int Revision { get; set; }
    public required string Name { get; set; }
    public required string Protocol { get; set; }
    public required string SubsystemId { get; set; }

    /// <summary>只有能源管理的表有類型。</summary>
    public string? MeterKind { get; set; }

    public int Loops { get; set; }
    public int LoopStride { get; set; }
    public int RegisterBlock { get; set; }
    public int CoilBlock { get; set; }
    public List<DeviceTemplatePoint> Points { get; set; } = [];
}
