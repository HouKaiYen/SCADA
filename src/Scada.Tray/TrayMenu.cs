using System.Reflection;

namespace Scada.Tray;

internal enum TrayCommand { Open, Start, Restart, Quit }

internal sealed record TrayMenuItem(TrayCommand Command, string Text, bool Enabled);

/// <summary>提示與右鍵選單的文字與項目，不依賴視窗。</summary>
internal static class TrayMenu
{
    public static string Tooltip(TrayState state) => "SCADA：" + state switch
    {
        TrayState.Ready => "正常運行",
        TrayState.Starting => "啟動中",
        TrayState.Stopped => "已停止",
        TrayState.TrialEnded => "試用已結束，監控已停止",
        _ => "服務異常",
    };

    public static string ReadVersion(Assembly assembly)
    {
        string? info = assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;
        if (!string.IsNullOrWhiteSpace(info))
        {
            int metadata = info.IndexOf('+');
            return metadata >= 0 ? info[..metadata] : info;
        }
        return assembly.GetName().Version?.ToString(3) ?? "0.0.0";
    }

    public static IReadOnlyList<string> Info(TrayReading reading, string? fallbackVersion = null)
    {
        List<string> lines = [Tooltip(reading.State)];
        string? version = !string.IsNullOrWhiteSpace(reading.Host?.Version)
            ? reading.Host.Version
            : fallbackVersion;
        if (!string.IsNullOrWhiteSpace(version))
        {
            lines.Add($"版本：{version}");
        }
        if (reading.Host is not { } host)
        {
            return lines;
        }

        lines.Add($"內網 IP：{(host.InternalAddresses.Count == 0 ? "未開放" : string.Join('、', host.InternalAddresses))}");
        lines.Add($"對外 IP：{(string.IsNullOrEmpty(host.ExternalAddress) ? "未開放" : host.ExternalAddress)}");
        lines.Add($"連接埠：{host.Port}（網頁與後端共用）");
        HostLicense license = host.License;
        if (!license.IsTrial)
        {
            lines.Add(license.PointLimit is int limit
                ? $"授權 {limit} 點，已用 {license.UsedPoints}，剩 {Math.Max(0, limit - license.UsedPoints)}"
                : $"授權不限點數，已用 {license.UsedPoints} 點");
            return lines;
        }

        if (host.Running)
        {
            lines.Add(license.TrialSeconds is int seconds ? $"試用剩 {Span(seconds)}" : "試用不限時間");
        }
        // 試用中仍有上限代表已授權但點數超過
        lines.Add(license.PointLimit is int exceeded
            ? $"授權 {exceeded} 點，已用 {license.UsedPoints} 點，超過授權點數"
            : $"未授權，已用 {license.UsedPoints} 點");
        return lines;
    }

    public static IReadOnlyList<TrayMenuItem> Commands(TrayReading reading)
    {
        if (!reading.ServiceRunning)
        {
            return [new(TrayCommand.Start, "啟動 SCADA", true)];
        }

        bool canControl = reading.State != TrayState.Starting;
        return
        [
            new(TrayCommand.Open, "開啟 SCADA", true),
            new(TrayCommand.Restart, "重新啟動 SCADA", canControl),
            new(TrayCommand.Quit, "結束 SCADA", canControl),
        ];
    }

    private static string Span(int seconds)
    {
        TimeSpan time = TimeSpan.FromSeconds(seconds);
        return time.TotalHours >= 1 ? $"{(int)time.TotalHours} 小時 {time.Minutes} 分"
            : time.TotalMinutes >= 1 ? $"{time.Minutes} 分" : "不到 1 分";
    }
}

internal enum OpenStep { Wait, Start, Open, Fail }

/// <summary>捷徑要求開啟網頁：必要時啟動服務，可用後才開啟。</summary>
internal sealed class PendingOpen
{
    private bool pending;
    private bool started;

    public void Request() => (pending, started) = (true, false);

    public void Cancel() => pending = false;

    public OpenStep Next(TrayReading reading, bool busy)
    {
        if (!pending || busy)
        {
            return OpenStep.Wait;
        }

        OpenStep step = reading switch
        {
            { State: TrayState.Ready or TrayState.TrialEnded } => OpenStep.Open,
            { ServiceRunning: false } => started ? OpenStep.Fail : OpenStep.Start,
            { State: TrayState.Failed } => OpenStep.Fail,
            _ => OpenStep.Wait,
        };
        started |= step == OpenStep.Start;
        pending = step is OpenStep.Wait or OpenStep.Start;
        return step;
    }
}
