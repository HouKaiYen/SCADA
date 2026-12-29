using Scada.Server.Modules;
using Scada.Server.Modules.Communication.Modbus;

namespace Scada.Server.Tests.Communication;

/// <summary>新增位址的輸入解析：逐列、起訖區間與備註長度。</summary>
public sealed class ModbusAddressRulesTests
{
    [Fact]
    public void RowsSkipHeaderAndReportOtherBadLines()
    {
        ValidationFailure failure = new();
        (List<ModbusAddressService.Wanted>? addresses, List<object>? errors) = ModbusAddressService.ReadInput(
            new(null, null, null, [new("位址", null), new(" 40001 ", " 電壓 "), new("abc", null)]), failure);

        Assert.False(failure.HasErrors);
        Assert.Equal("電壓", Assert.Single(addresses).Note);
        Assert.Contains("line = 3", Assert.Single(errors).ToString());
    }

    [Fact]
    public void RangeExpandsWithoutNoteWhenMoreThanOne()
    {
        ValidationFailure failure = new();
        (List<ModbusAddressService.Wanted>? addresses, _) = ModbusAddressService.ReadInput(new("40001", "40003", "電壓", null), failure);

        Assert.False(failure.HasErrors);
        Assert.Equal([0, 1, 2], addresses.Select(item => item.Offset));
        Assert.All(addresses, item => Assert.Equal("", item.Note));
    }

    [Theory]
    [InlineData("x", null)]
    [InlineData("40001", "30001")]
    [InlineData("40002", "40001")]
    [InlineData("40001", "40501")]
    public void BadRangeIsRejected(string from, string? to)
    {
        ValidationFailure failure = new();
        ModbusAddressService.ReadInput(new(from, to, null, null), failure);

        Assert.True(failure.HasErrors);
    }

    [Fact]
    public void NoteOverTwoHundredCharactersIsRejected()
    {
        ValidationFailure failure = new();
        ModbusAddressService.ReadInput(new("40001", null, new string('a', 201), null), failure);

        Assert.True(failure.HasErrors);
    }
}
