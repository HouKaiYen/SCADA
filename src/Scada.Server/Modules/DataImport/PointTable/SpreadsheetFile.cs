using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Xml;
using System.Xml.Linq;
using Microsoft.VisualBasic.FileIO;

namespace Scada.Server.Modules.DataImport.PointTable;

/// <summary>讀寫 CSV 與 Excel（.xlsx）的第一張工作表；只處理文字與數值，公式一律拒絕。</summary>
internal static class SpreadsheetFile
{
    private static readonly XNamespace Spreadsheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private static readonly XNamespace DocumentRelationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private static readonly XNamespace PackageRelationships = "http://schemas.openxmlformats.org/package/2006/relationships";
    private static readonly XNamespace ContentTypes = "http://schemas.openxmlformats.org/package/2006/content-types";

    /// <summary>一列與它在檔案中的列號（從 1 起算）。</summary>
    internal sealed record Row(int Number, string[] Cells);

    /// <summary>內容無法解析時可能發生的例外；呼叫端一律視為檔案格式不正確。</summary>
    public static bool IsUnreadable(Exception error) =>
        error is InvalidDataException or XmlException or DecoderFallbackException or MalformedLineException;

    /// <param name="columns">最多欄數；Excel 每列固定回傳這麼多欄，超出即拒絕。</param>
    public static IEnumerable<Row> Read(Stream source, string extension, int columns) => extension switch
    {
        ".csv" => ReadCsv(source),
        ".xlsx" => ReadWorkbook(source, columns),
        _ => throw new InvalidDataException("只支援 .xlsx 與 .csv 檔案")
    };

    /// <summary>產生只有一張工作表的 Excel；全部以文字儲存，位址開頭的 0 不會消失，也不會被當成公式。</summary>
    public static byte[] WriteWorkbook(IEnumerable<string[]> rows)
    {
        using MemoryStream target = new();
        using (ZipArchive archive = new(target, ZipArchiveMode.Create, leaveOpen: true))
        {
            Save(archive, "[Content_Types].xml", new XElement(ContentTypes + "Types",
                new XElement(ContentTypes + "Default", new XAttribute("Extension", "rels"),
                    new XAttribute("ContentType", "application/vnd.openxmlformats-package.relationships+xml")),
                new XElement(ContentTypes + "Default", new XAttribute("Extension", "xml"),
                    new XAttribute("ContentType", "application/xml")),
                Override("/xl/workbook.xml", "sheet.main"), Override("/xl/worksheets/sheet1.xml", "worksheet")));
            Save(archive, "_rels/.rels", Link("officeDocument", "xl/workbook.xml"));
            Save(archive, "xl/workbook.xml", new XElement(Spreadsheet + "workbook",
                new XAttribute(XNamespace.Xmlns + "r", DocumentRelationships),
                new XElement(Spreadsheet + "sheets", new XElement(Spreadsheet + "sheet", new XAttribute("name", "點表"),
                    new XAttribute("sheetId", 1), new XAttribute(DocumentRelationships + "id", "rId1")))));
            Save(archive, "xl/_rels/workbook.xml.rels", Link("worksheet", "worksheets/sheet1.xml"));
            Save(archive, "xl/worksheets/sheet1.xml", new XElement(Spreadsheet + "worksheet",
                new XElement(Spreadsheet + "sheetData", rows.Select((cells, row) => new XElement(Spreadsheet + "row",
                    new XAttribute("r", row + 1), cells.Select((text, column) => (text, column)).Where(cell => cell.text.Length > 0)
                        .Select(cell => new XElement(Spreadsheet + "c", new XAttribute("r", ColumnName(cell.column) + (row + 1)),
                            new XAttribute("t", "inlineStr"), new XElement(Spreadsheet + "is", new XElement(Spreadsheet + "t",
                                new XAttribute(XNamespace.Xml + "space", "preserve"), cell.text)))))))));
        }
        return target.ToArray();

        static XElement Override(string part, string type) => new(ContentTypes + "Override", new XAttribute("PartName", part),
            new XAttribute("ContentType", $"application/vnd.openxmlformats-officedocument.spreadsheetml.{type}+xml"));
        static XElement Link(string type, string part) => new(PackageRelationships + "Relationships",
            new XElement(PackageRelationships + "Relationship", new XAttribute("Id", "rId1"),
                new XAttribute("Type", $"{DocumentRelationships}/{type}"), new XAttribute("Target", part)));
    }

    private static void Save(ZipArchive archive, string path, XElement content)
    {
        using Stream entry = archive.CreateEntry(path).Open();
        content.Save(entry, SaveOptions.DisableFormatting);
    }

    private static IEnumerable<Row> ReadCsv(Stream source)
    {
        using TextFieldParser parser = new(source, new UTF8Encoding(false, true), true, leaveOpen: true)
        {
            HasFieldsEnclosedInQuotes = true,
            TrimWhiteSpace = false
        };
        parser.SetDelimiters(",");
        while (!parser.EndOfData)
        {
            // 讀完最後一列後 LineNumber 為 -1，所以在讀取前先取；空白列會被略過
            int number = (int)parser.LineNumber;
            yield return new Row(number, parser.ReadFields()!);
        }
    }

    private static Row[] ReadWorkbook(Stream source, int columns)
    {
        using ZipArchive workbook = new(source, ZipArchiveMode.Read, leaveOpen: true);
        return [.. new WorkbookReader(workbook, columns).ReadRows()];
    }

    private static string ColumnName(int index) =>
        (index >= 26 ? ColumnName(index / 26 - 1) : "") + (char)('A' + index % 26);

    private sealed class WorkbookReader(ZipArchive workbook, int columns)
    {
        public IEnumerable<Row> ReadRows()
        {
            XElement? shared = ReadXml("xl/sharedStrings.xml");
            string[] strings = shared?.Elements(Spreadsheet + "si").Select(ReadText).ToArray() ?? [];
            XElement sheet = ReadXml(FirstWorksheetPath()) ?? throw new InvalidDataException("找不到工作表");
            int previous = 0;
            foreach (XElement row in sheet.Element(Spreadsheet + "sheetData")?.Elements(Spreadsheet + "row") ?? [])
            {
                int number = (int?)row.Attribute("r") ?? previous + 1;
                previous = number;
                yield return new Row(number, ReadCells(row, strings));
            }
        }

        private string[] ReadCells(XElement row, string[] strings)
        {
            string[] cells = [.. Enumerable.Repeat("", columns)];
            HashSet<int> seen = [];
            foreach (XElement cell in row.Elements(Spreadsheet + "c"))
            {
                string address = (string?)cell.Attribute("r") ?? "";
                int column = ColumnOf(address);
                string value = cell.Element(Spreadsheet + "v")?.Value ?? "";
                bool inline = (string?)cell.Attribute("t") == "inlineStr";
                if (column >= columns && value.Length == 0 && !inline)
                {
                    continue; // 只有格式、沒有內容的儲存格
                }
                if (column < 0 || column >= columns || !seen.Add(column))
                {
                    throw new InvalidDataException($"儲存格 {address} 超出點表的欄位範圍");
                }
                if (cell.Element(Spreadsheet + "f") is not null)
                {
                    throw new InvalidDataException($"儲存格 {address} 是公式，請改成固定的內容");
                }

                cells[column] = (string?)cell.Attribute("t") switch
                {
                    "inlineStr" => ReadText(cell),
                    "s" when int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out int index)
                        && index < strings.Length => strings[index],
                    null or "n" or "str" => value,
                    _ => throw new InvalidDataException($"儲存格 {address} 的內容不是文字或數字")
                };
            }
            return cells;
        }

        private static int ColumnOf(string address)
        {
            int letters = address.TakeWhile(char.IsAsciiLetterUpper).Count();
            return letters is 0 or > 3 || letters == address.Length || !address.Skip(letters).All(char.IsAsciiDigit)
                ? -1
                : address.Take(letters).Aggregate(0, (sum, letter) => sum * 26 + letter - 'A' + 1) - 1;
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
                throw new InvalidDataException("找不到工作表");
            }
            string path = target.StartsWith('/') ? target[1..] : "xl/" + target;
            if (!path.StartsWith("xl/worksheets/", StringComparison.Ordinal) || !path.EndsWith(".xml", StringComparison.Ordinal)
                || path["xl/worksheets/".Length..].Contains('/') || path.Contains('\\') || path.Contains("..", StringComparison.Ordinal))
            {
                throw new InvalidDataException("工作表位置不正確");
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
                MaxCharactersInDocument = 20_000_000
            });
            return XElement.Load(xml);
        }

        /// <summary>不含注音標示（rPh），否則中文、日文名稱會多出讀音。</summary>
        private static string ReadText(XElement element) => string.Concat(element.Descendants(Spreadsheet + "t")
            .Where(text => text.Parent?.Name != Spreadsheet + "rPh").Select(text => text.Value));
    }
}
