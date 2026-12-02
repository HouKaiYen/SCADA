using System.IO.Compression;
using System.Text;
using System.Xml;
using System.Xml.Linq;
using Microsoft.VisualBasic.FileIO;

namespace Scada.Server.Modules.Points;

internal static class PointBindingImport
{
    private const int MaxRows = 501;
    private static readonly string[] Header = ["pointId", "expectedAddress", "address"];
    private static readonly XNamespace Spreadsheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private static readonly XNamespace DocumentRelationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private static readonly XNamespace PackageRelationships = "http://schemas.openxmlformats.org/package/2006/relationships";

    internal sealed record Row(int RowNumber, string PointId, string ExpectedAddress, string Address);

    public static IReadOnlyList<Row> Read(Stream source, string extension)
    {
        IEnumerable<string[]> rows = extension switch
        {
            ".csv" => ReadCsv(source),
            ".xlsx" => ReadWorkbook(source),
            _ => throw new InvalidDataException("Unsupported point import format.")
        };
        string[][] values = rows.Take(MaxRows + 1).ToArray();
        if (values.Length is < 2 or > MaxRows || !values[0].SequenceEqual(Header, StringComparer.OrdinalIgnoreCase)
            || values.Any(row => row.Length != Header.Length))
        {
            throw new InvalidDataException("Expected pointId, expectedAddress and address columns and up to 500 rows.");
        }
        return values.Skip(1).Select((row, index) => new Row(index + 2, row[0], row[1], row[2])).ToArray();
    }

    private static IEnumerable<string[]> ReadCsv(Stream source)
    {
        using TextFieldParser parser = new(source, new UTF8Encoding(false, true), true, leaveOpen: true)
        {
            HasFieldsEnclosedInQuotes = true,
            TrimWhiteSpace = false
        };
        parser.SetDelimiters(",");
        while (!parser.EndOfData)
        {
            yield return parser.ReadFields()!;
        }
    }

    private static IEnumerable<string[]> ReadWorkbook(Stream source)
    {
        using ZipArchive workbook = new(source, ZipArchiveMode.Read, leaveOpen: true);
        WorkbookReader reader = new(workbook);
        return reader.ReadRows().Take(MaxRows + 1).ToArray();
    }

    private sealed class WorkbookReader(ZipArchive workbook)
    {
        public IEnumerable<string[]> ReadRows()
        {
            XElement? shared = ReadXml("xl/sharedStrings.xml");
            string[] strings = shared?.Elements(Spreadsheet + "si").Select(ReadText).ToArray() ?? [];
            XElement sheet = ReadXml(FirstWorksheetPath()) ?? throw new InvalidDataException("Worksheet missing.");
            foreach (XElement row in sheet.Element(Spreadsheet + "sheetData")?.Elements(Spreadsheet + "row") ?? [])
            {
                string[] columns = ["", "", ""];
                HashSet<int> seen = [];
                foreach (XElement cell in row.Elements(Spreadsheet + "c"))
                {
                    string? address = (string?)cell.Attribute("r");
                    if (address is not { Length: >= 2 } || address[0] is < 'A' or > 'C'
                        || !address.AsSpan(1).ToString().All(char.IsAsciiDigit)
                        || cell.Element(Spreadsheet + "f") is not null || !seen.Add(address[0] - 'A'))
                    {
                        throw new InvalidDataException("Unsupported worksheet cell.");
                    }

                    string value = cell.Element(Spreadsheet + "v")?.Value ?? "";
                    columns[address[0] - 'A'] = (string?)cell.Attribute("t") switch
                    {
                        "inlineStr" => ReadText(cell),
                        "s" when int.TryParse(value, out int index) && index >= 0 && index < strings.Length => strings[index],
                        null or "str" => value,
                        _ => throw new InvalidDataException("Unsupported worksheet value.")
                    };
                }
                yield return columns;
            }
        }

        private string FirstWorksheetPath()
        {
            XElement? sheet = ReadXml("xl/workbook.xml")?.Element(Spreadsheet + "sheets")?.Elements(Spreadsheet + "sheet").FirstOrDefault();
            string? id = (string?)sheet?.Attribute(DocumentRelationships + "id");
            XElement? link = id is null ? null : ReadXml("xl/_rels/workbook.xml.rels")?.Elements(PackageRelationships + "Relationship")
                .FirstOrDefault(item => (string?)item.Attribute("Id") == id);
            string? target = (string?)link?.Attribute("Target");
            if ((string?)link?.Attribute("Type") != DocumentRelationships.NamespaceName + "/worksheet"
                || (string?)link?.Attribute("TargetMode") == "External" || target is null)
            {
                throw new InvalidDataException("Worksheet missing.");
            }
            string path = target.StartsWith('/') ? target[1..] : "xl/" + target;
            if (!path.StartsWith("xl/worksheets/", StringComparison.Ordinal) || !path.EndsWith(".xml", StringComparison.Ordinal)
                || path["xl/worksheets/".Length..].Contains('/') || path.Contains('\\') || path.Contains("..", StringComparison.Ordinal))
            {
                throw new InvalidDataException("Unsupported worksheet path.");
            }
            return path;
        }

        private XElement? ReadXml(string path)
        {
            ZipArchiveEntry? entry = workbook.GetEntry(path);
            if (entry is null)
            {
                return null;
            }
            using Stream content = entry.Open();
            using XmlReader xml = XmlReader.Create(content, new XmlReaderSettings
            {
                DtdProcessing = DtdProcessing.Prohibit,
                MaxCharactersInDocument = 2_000_000
            });
            return XElement.Load(xml);
        }

        private static string ReadText(XElement element) =>
            string.Concat(element.Descendants(Spreadsheet + "t").Select(text => text.Value));
    }
}
