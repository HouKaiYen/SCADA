namespace Scada.Tray;

/// <summary>右下角各狀態的 SCADA 圖示，以顏色與符號區分。</summary>
internal sealed class TrayIcons : IDisposable
{
    private readonly Icon ok = Load("ok");
    private readonly Icon warn = Load("warn");
    private readonly Icon off = Load("off");
    private readonly Icon bad = Load("bad");

    public Icon this[TrayState state] => state switch
    {
        TrayState.Ready => ok,
        TrayState.Starting => warn,
        TrayState.Stopped => off,
        _ => bad,
    };

    public void Dispose()
    {
        ok.Dispose();
        warn.Dispose();
        off.Dispose();
        bad.Dispose();
    }

    private static Icon Load(string name)
    {
        using Stream stream = typeof(TrayIcons).Assembly.GetManifestResourceStream($"Scada.Tray.Icons.{name}.ico")!;
        return new Icon(stream, SystemInformation.SmallIconSize);
    }
}
