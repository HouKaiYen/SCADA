namespace Scada.Tray.Tests;

public sealed class TrayIconsTests
{
    [Fact]
    public void EachStatusKindHasItsOwnScadaIcon()
    {
        using TrayIcons icons = new();
        Assert.Equal(4, Enum.GetValues<TrayState>().Select(state => icons[state]).Distinct().Count());
        Assert.Same(icons[TrayState.Failed], icons[TrayState.TrialEnded]);
    }

    [Theory]
    [InlineData("app")]
    [InlineData("ok")]
    [InlineData("warn")]
    [InlineData("off")]
    [InlineData("bad")]
    public void IconFileContainsEveryWindowsSize(string name)
    {
        using Stream stream = typeof(TrayIcons).Assembly.GetManifestResourceStream($"Scada.Tray.Icons.{name}.ico")!;
        using BinaryReader reader = new(stream);
        reader.ReadInt32();
        int count = reader.ReadInt16();
        List<int> sizes = [];
        for (int index = 0; index < count; index++)
        {
            byte width = reader.ReadByte();
            sizes.Add(width == 0 ? 256 : width);
            reader.ReadBytes(15);
        }
        Assert.Equal([16, 20, 24, 32, 48, 256], sizes);
    }
}
