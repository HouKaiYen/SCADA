using System.Text;
using Scada.Server.Modules.Acquisition.PointTable;
using Scada.Server.Modules.Points;

namespace Scada.Server.Tests.Acquisition;

public sealed class PointTableFileTests
{
    private static PointTableFile Csv(string text) =>
        PointTableFile.Read(new MemoryStream(Encoding.UTF8.GetBytes(text)), ".csv");

    [Fact]
    public void DownloadedWorkbookCanBeReadBack()
    {
        string[] header = [.. PointTableColumns.All];
        string[] row = [.. header.Select(name => name == "位址" ? "00001" : name == "點位名稱" ? "=風機 <1> & \"A\"" : "")];
        byte[] workbook = SpreadsheetFile.WriteWorkbook([header, row]);

        PointTableFile file = PointTableFile.Read(new MemoryStream(workbook), ".xlsx");

        Assert.Empty(file.Problems);
        PointTableRow read = Assert.Single(file.Rows);
        Assert.Equal(2, read.Number);
        Assert.Equal("00001", read["位址"]);
        Assert.Equal("=風機 <1> & \"A\"", read["點位名稱"]);
    }

    [Fact]
    public void ColumnsMayComeInAnyOrderAndBlankRowsAreSkippedButStillNumbered()
    {
        PointTableFile file = Csv("點位名稱,設備\n溫度,AHU-01\n,\n濕度,AHU-01\n");

        Assert.Empty(file.Problems);
        Assert.Equal([2, 4], file.Rows.Select(row => row.Number));
        Assert.Equal("AHU-01", file.Rows[1]["設備"]);
        Assert.Equal("", file.Rows[1]["位址"]);
    }

    [Theory]
    [InlineData("設備,點位名稱,備註\nA,B,C\n", "不認得的欄位「備註」")]
    [InlineData("設備,位址\nA,40001\n", "缺少欄位「點位名稱」")]
    [InlineData("設備,點位名稱,設備\nA,B,C\n", "欄位「設備」重複")]
    [InlineData("設備,點位名稱\n", "點表沒有任何資料列")]
    [InlineData("設備,點位名稱\nA,B,C\n", "第 2 列的欄數比標題多")]
    public void ProblemsWithTheHeaderAreExplained(string text, string expected) =>
        Assert.Contains(Csv(text).Problems, problem => problem.Message.Contains(expected, StringComparison.Ordinal));

    [Theory]
    [InlineData("40001", "holdingRegister", 0)]
    [InlineData("1", "coil", 0)]
    [InlineData("00012", "coil", 11)]
    [InlineData("AI-3", "analogInput", 3)]
    [InlineData("bv 12", "binaryValue", 12)]
    public void AddressesFollowTheNotationUsedOnScreen(string text, string area, int offset)
    {
        bool bacnet = !char.IsAsciiDigit(text[0]);

        Assert.Equal((area, offset), PointTableAddress.Parse(text, bacnet));
    }

    [Theory]
    [InlineData("50001", false)]
    [InlineData("AI-3", false)]
    [InlineData("40001", true)]
    [InlineData("XX-1", true)]
    public void AddressesOfTheWrongKindAreRejected(string text, bool bacnet) =>
        Assert.Null(PointTableAddress.Parse(text, bacnet));
}
