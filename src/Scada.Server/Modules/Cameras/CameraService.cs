using Scada.Server.Modules.Cameras.Streaming;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Cameras;

internal sealed record CameraInput(int Revision, Guid? PageId, string? Name, double? X, double? Y, double? Bearing,
    double? FieldOfView, VideoSourceInput? Source);

/// <summary>
/// Source 只給工程人員；監控使用者只知道是否已設定來源。Online 為攝影機是否連得上，尚未檢查或無法判斷時為 null。
/// </summary>
internal sealed record CameraView(Guid Id, int Revision, Guid PageId, int Number, string Name, double X, double Y,
    double Bearing, double FieldOfView, bool Configured, bool? Online, VideoSourceView? Source);

/// <summary>監視頁面的攝影機。</summary>
internal sealed class CameraService(ScadaDbContext database, CameraSecrets secrets, CameraVideoOptions options,
    CameraRelaySignal signal, CameraReachability reachability)
{
    public const string Subsystem = "surveillance";
    private const int MaxName = 80;
    private const int MaxPerPage = 200;

    public async Task<CameraView[]> ListAsync(Guid pageId, bool withSource, CancellationToken token)
    {
        return [.. (await database.Set<Camera>().AsNoTracking().Where(item => item.PageId == pageId)
            .OrderBy(item => item.Number).ToListAsync(token)).Select(item => View(item, withSource))];
    }

    public Task<Guid?> PageOfAsync(Guid id, CancellationToken token) =>
        database.Set<Camera>().Where(item => item.Id == id).Select(item => (Guid?)item.PageId).SingleOrDefaultAsync(token);

    public async Task<OperationResult> SaveAsync(Guid id, CameraInput input, CancellationToken token)
    {
        ValidationFailure failure = Check(id, input);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        Guid page = input.PageId!.Value;
        if (!await database.Set<SitePage>().AnyAsync(item => item.Id == page, token))
        {
            return OperationResult.Missing;
        }

        Camera? camera = await database.Set<Camera>().FindAsync([id], token);
        if ((camera?.Revision ?? 0) != input.Revision)
        {
            return OperationResult.Conflict;
        }

        string name = input.Name!.Trim();
        if (camera?.PageId != page)
        {
            HashSet<int> used = [.. await database.Set<Camera>().Where(item => item.PageId == page)
                .Select(item => item.Number).ToListAsync(token)];
            if (used.Count >= MaxPerPage)
            {
                failure.Add("pageId", $"一個頁面最多 {MaxPerPage} 台攝影機");
                return OperationResult.Rejected(failure);
            }

            if (camera is null)
            {
                camera = new Camera { Id = id, Name = name };
                database.Add(camera);
            }

            camera.PageId = page;
            camera.Number = Enumerable.Range(1, MaxPerPage).First(number => !used.Contains(number));
        }

        camera.Name = name;
        (camera.X, camera.Y) = (input.X!.Value, input.Y!.Value);
        (camera.Bearing, camera.FieldOfView) = (input.Bearing!.Value, input.FieldOfView!.Value);
        camera.Source.Apply(input.Source!, secrets);
        camera.Revision = input.Revision + 1;
        if (!await DatabaseWrites.TrySaveAsync(database, token))
        {
            return OperationResult.Conflict;
        }

        signal.Changed();
        return OperationResult.Completed(View(camera, true));
    }

    public async Task<OperationResult> DeleteAsync(Guid id, int revision, CancellationToken token)
    {
        Camera? camera = await database.Set<Camera>().FindAsync([id], token);
        if (camera is null)
        {
            return OperationResult.Missing;
        }

        if (camera.Revision != revision)
        {
            return OperationResult.Conflict;
        }

        database.Remove(camera);
        if (!await DatabaseWrites.TrySaveAsync(database, token))
        {
            return OperationResult.Conflict;
        }

        signal.Changed();
        return OperationResult.Applied;
    }

    private ValidationFailure Check(Guid id, CameraInput input)
    {
        ValidationFailure failure = new();
        if (id == Guid.Empty || input.Revision < 0)
        {
            failure.Add("", "識別碼或修訂號不正確");
        }

        if (input.PageId is null)
        {
            failure.Add("pageId", "請指定所在頁面");
        }

        if (input.Name?.Trim() is not { Length: > 0 and <= MaxName })
        {
            failure.Add("name", $"名稱必填且不超過 {MaxName} 字");
        }

        if (input.X is not (>= 0 and <= 100) || input.Y is not (>= 0 and <= 100))
        {
            failure.Add("x", "位置須在圖面範圍內");
        }

        if (input.Bearing is not (>= 0 and < 360))
        {
            failure.Add("bearing", "朝向須為 0 以上、未滿 360 度");
        }

        if (input.FieldOfView is not (>= 15 and <= 150))
        {
            failure.Add("fieldOfView", "視角須為 15–150 度");
        }

        VideoSource.Check(input.Source, options, failure);
        return failure;
    }

    private CameraView View(Camera camera, bool withSource)
    {
        return new CameraView(camera.Id, camera.Revision, camera.PageId, camera.Number, camera.Name, camera.X, camera.Y,
            camera.Bearing, camera.FieldOfView, camera.Source.Url is not null,
            reachability.Of(camera.Id), withSource ? camera.Source.View() : null);
    }
}
