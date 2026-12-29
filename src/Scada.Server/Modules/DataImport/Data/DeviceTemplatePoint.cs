namespace Scada.Server.Modules.DataImport;

/// <summary>設備設定檔第 1 迴路的一個點位。</summary>
internal sealed class DeviceTemplatePoint
{
    public Guid TemplateId { get; set; }
    public int Position { get; set; }
    public required string Name { get; set; }
    public required string Area { get; set; }
    public int Address { get; set; }
    public string? Format { get; set; }
    public bool LowWordFirst { get; set; }
    public bool SwapBytes { get; set; }
    public int? Decimals { get; set; }
    public required string Unit { get; set; }
    public string? MeterItem { get; set; }
    public bool Writable { get; set; }
    /// <summary>由現有設備帶入的其他設定（JSON）。</summary>
    public string? Settings { get; set; }
}
