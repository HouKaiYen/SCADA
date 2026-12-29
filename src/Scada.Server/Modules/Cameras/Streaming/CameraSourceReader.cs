using Scada.Server.Modules.Cameras.ElevatorCameras;
using System.Net;
using System.Net.Sockets;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Cameras.Streaming;

/// <summary>已儲存的影像來源，供轉發程式連線使用；內容含憑證，不可寫入紀錄或回傳。</summary>
internal sealed class CameraSourceReader(ScadaDbContext database, CameraSecrets secrets, CameraVideoOptions options)
{
    /// <summary>所有已設定來源的攝影機與車廂監視器：轉發路徑名稱對應含憑證的連結。</summary>
    public async Task<Dictionary<string, string>> AllAsync(CancellationToken token)
    {
        var cameras = await database.Set<Camera>().AsNoTracking().Where(item => item.Source.Url != null)
            .Select(item => new { item.Id, item.Source }).ToListAsync(token);
        var elevators = await database.Set<ElevatorCamera>().AsNoTracking().Where(item => item.Source.Url != null)
            .Select(item => new { Id = item.EquipmentId, item.Source }).ToListAsync(token);
        return cameras.Concat(elevators).ToDictionary(item => MediaRelay.PathOf(item.Id), item => Address(item.Source));
    }

    /// <summary>攝影機所屬的子系統，用來判斷查看權限；不存在或尚未設定來源時為 null。</summary>
    public async Task<string?> SubsystemOfAsync(Guid id, CancellationToken token)
    {
        return await database.Set<Camera>().AnyAsync(item => item.Id == id && item.Source.Url != null, token)
            ? CameraService.Subsystem
            : await database.Set<ElevatorCamera>().AnyAsync(item => item.EquipmentId == id && item.Source.Url != null, token)
                ? ElevatorCameraService.Subsystem
                : null;
    }

    /// <summary>編輯中的來源；沒有重新輸入密碼時沿用該攝影機已保存的。</summary>
    public async Task<string> DraftAsync(VideoSourceInput input, Guid? cameraId, CancellationToken token)
    {
        VideoSource source = cameraId is { } id
            ? (await database.Set<Camera>().AsNoTracking().FirstOrDefaultAsync(item => item.Id == id, token))?.Source
                ?? (await database.Set<ElevatorCamera>().AsNoTracking()
                    .FirstOrDefaultAsync(item => item.EquipmentId == id, token))?.Source
                ?? new VideoSource()
            : new VideoSource();
        source.Apply(input, secrets);
        return Address(source);
    }

    /// <summary>主機名稱解析到伺服器本機時不可連線，避免攝影機設定被用來探測主機上的服務。</summary>
    public async Task<bool> ReachesLocalAsync(string address, CancellationToken token)
    {
        if (options.AllowLocalSources)
        {
            return false;
        }

        try
        {
            IPAddress[] found = await Dns.GetHostAddressesAsync(new Uri(address).DnsSafeHost, token);
            return found.Any(VideoAddress.IsLocal);
        }
        catch (SocketException)
        {
            // 查不到的主機名稱連不上，由播放端說明
            return false;
        }
    }

    private string Address(VideoSource source)
    {
        return VideoAddress.WithCredentials(source.Url!, source.Username, secrets.Reveal(source.ProtectedPassword));
    }
}
