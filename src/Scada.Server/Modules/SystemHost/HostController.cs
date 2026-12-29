using System.Diagnostics;
using System.Net;
using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Deployment;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Licensing;

namespace Scada.Server.Modules.SystemHost;

/// <summary>主機狀態與設定；系統設定頁與右下角圖示使用。</summary>
[Controller]
[Route("api")]
internal sealed class HostController(IServiceHost host, StartupSettingFile startup, ServerRestart restart,
    LicenseWorker license,
    DeploymentAccess access, IServer server, IConfiguration configuration) : ControllerBase
{
    internal const string StatusPolicy = "host-status";

    private static readonly DateTimeOffset StartedAt = Process.GetCurrentProcess().StartTime.ToUniversalTime();
    private static readonly string SoftwareVersion = ReadVersion(typeof(HostController).Assembly);

    internal sealed record StartupSettingInput
    {
        public required bool StartsAtBoot { get; init; }
    }

    /// <summary>
    /// installed 為安裝版（Windows 服務）；running 為 false 表示試用已結束、監控已停止；
    /// externalAddress 為對外連線設定的固定 IP，沒有設定時為 null。
    /// </summary>
    internal sealed record HostStatusView(bool Installed, bool Running, DateTimeOffset StartedAt,
        IReadOnlyList<string> InternalAddresses, string? ExternalAddress, string Scheme, int Port, bool StartsAtBoot,
        LicenseSummary License, string Version);

    internal static string ReadVersion(Assembly assembly)
    {
        string? info = assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;
        if (!string.IsNullOrWhiteSpace(info))
        {
            int metadata = info.IndexOf('+');
            return metadata >= 0 ? info[..metadata] : info;
        }
        return assembly.GetName().Version?.ToString(3) ?? "0.0.0";
    }

    /// <summary>
    /// 工程人員，或主機本機未登入的直接連線（右下角圖示）。經對外入口連入的請求即使來自本機位址也不算本機。
    /// </summary>
    internal static bool CanReadStatus(HttpContext context) => context.User.IsInRole(AccountsModule.Engineer)
        || RequestOrigin.SourceOf(context) is { External: false } source && IPAddress.IsLoopback(source.Address)
            && !context.Request.Cookies.ContainsKey(AccountsModule.SessionCookie);

    [HttpGet("host-status")]
    [Authorize(Policy = StatusPolicy)]
    [ProducesResponseType<HostStatusView>(StatusCodes.Status200OK)]
    public IResult Status()
    {
        ListeningEndpoint endpoint = ListeningEndpoint.Describe(
            server.Features.Get<IServerAddressesFeature>()?.Addresses ?? [], ListeningEndpoint.Interfaces(), access.Approves);
        return Results.Ok(new HostStatusView(host.Installed, license.Allowed, StartedAt, endpoint.InternalAddresses,
            configuration["Deployment:Proxy:PublicIp"], endpoint.Scheme, endpoint.Port, startup.Read(),
            license.Summary(), SoftwareVersion));
    }

    [HttpPut("startup-setting")]
    [Authorize(Roles = AccountsModule.Engineer)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [AuditedOperation("startup-setting.update", "startup-setting")]
    public IResult UpdateStartup([FromBody] StartupSettingInput input)
    {
        if (!host.Installed)
        {
            return NotInstalled();
        }

        startup.Write(input.StartsAtBoot);
        // 紀錄要看得出是開啟還是關閉；名稱由稽核的固定對象代碼提供
        HttpContext.Items[AuditedOperationAttribute.TargetKey] = input.StartsAtBoot ? "startup-setting-on" : "startup-setting-off";
        return Results.NoContent();
    }

    [HttpPost("server-restarts")]
    [Authorize(Roles = AccountsModule.Engineer)]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [AuditedOperation("server.restart", "server")]
    public IResult Restart()
    {
        if (!host.Installed)
        {
            return NotInstalled();
        }

        restart.Request(User.Identity!.Name!);
        // 回覆送出後才關閉，畫面才收得到結果
        Response.OnCompleted(restart.StopAsync);
        return Results.Accepted();
    }

    private static IResult NotInstalled() =>
        Results.Problem("SCADA 不是以安裝版（Windows 服務）執行，只有安裝版可以使用。", statusCode: StatusCodes.Status409Conflict);
}
