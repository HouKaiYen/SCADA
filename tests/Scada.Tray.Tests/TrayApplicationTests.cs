using System.Windows.Forms;

namespace Scada.Tray.Tests;

public sealed class TrayApplicationTests
{
    [Fact]
    public void ClosingAfterQuitDoesNotFail()
    {
        Exception? failure = null;
        Thread thread = new(() => failure = Record.Exception(() =>
        {
            Assert.True(TrayOptions.TryParse([], out TrayOptions? options));
            // 與 Program 相同：訊息迴圈結束時會先釋放一次，using 再釋放一次
            using TrayApplication tray = new(options!);
            using System.Windows.Forms.Timer quit = new() { Interval = 1 };
            quit.Tick += (_, _) => tray.ExitThread();
            quit.Start();
            Application.Run(tray);
        }));
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        Assert.True(thread.Join(TimeSpan.FromSeconds(30)));
        Assert.Null(failure);
    }
}
