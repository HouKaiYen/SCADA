namespace Scada.Tray;

/// <summary>每個 Windows 工作階段只有一個圖示；後開啟者通知先開啟者開啟網頁。</summary>
internal sealed class SingleInstance : IDisposable
{
    private readonly EventWaitHandle open;
    private readonly Mutex mutex;

    public SingleInstance(string name)
    {
        // 事件先於 Mutex 建立，後開啟者送出的通知不會遺失
        open = new EventWaitHandle(false, EventResetMode.AutoReset, $@"Local\{name}.Open");
        mutex = new Mutex(true, $@"Local\{name}", out bool first);
        IsFirst = first;
    }

    public bool IsFirst { get; }

    public void SignalOpen() => open.Set();

    public IDisposable Listen(Action opened) => new Registration(
        ThreadPool.RegisterWaitForSingleObject(open, (_, _) => opened(), null, Timeout.Infinite, false));

    public void Dispose()
    {
        mutex.Dispose();
        open.Dispose();
    }

    private sealed class Registration(RegisteredWaitHandle handle) : IDisposable
    {
        public void Dispose() => handle.Unregister(null);
    }
}
