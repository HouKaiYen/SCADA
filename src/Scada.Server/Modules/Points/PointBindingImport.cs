namespace Scada.Server.Modules.Points;

internal static class PointBindingImport
{
    private const int MaxRows = 501;
    private static readonly string[] Header = ["pointId", "expectedAddress", "address"];

    internal sealed record Row(int RowNumber, string PointId, string ExpectedAddress, string Address);

    public static IReadOnlyList<Row> Read(Stream source, string extension)
    {
        string[][] values = [.. SpreadsheetFile.Read(source, extension, Header.Length).Take(MaxRows + 1).Select(row => row.Cells)];
        if (values.Length is < 2 or > MaxRows || !values[0].SequenceEqual(Header, StringComparer.OrdinalIgnoreCase)
            || values.Any(row => row.Length != Header.Length))
        {
            throw new InvalidDataException("Expected pointId, expectedAddress and address columns and up to 500 rows.");
        }
        return values.Skip(1).Select((row, index) => new Row(index + 2, row[0], row[1], row[2])).ToArray();
    }
}
