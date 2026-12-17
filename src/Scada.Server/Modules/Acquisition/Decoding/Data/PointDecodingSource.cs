namespace Scada.Server.Modules.Acquisition.Decoding;

/// <summary>解碼規則讀取的一個來源位址；用途為 value（數值或位元來源，依序）、decimals（小數位來源）或 multiplier（放大倍率來源）。</summary>
internal sealed record PointDecodingSource(string Role, int Ordinal, Guid SourcePointId)
{
    public const string Value = "value";
    public const string Decimals = "decimals";
    public const string Multiplier = "multiplier";
}
