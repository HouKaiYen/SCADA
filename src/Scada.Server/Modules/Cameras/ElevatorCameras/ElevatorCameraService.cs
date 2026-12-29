using Scada.Server.Modules.Cameras.Streaming;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Cameras.ElevatorCameras;

internal sealed record ElevatorCameraInput(int Revision, VideoSourceInput? Source);

/// <summary>Source 只給工程人員；尚未設定過的電梯修訂號為 0。</summary>
internal sealed record ElevatorCameraView(Guid EquipmentId, int Revision, bool Configured, bool? Online,
    VideoSourceView? Source);

/// <summary>電梯的車廂監視器。</summary>
internal sealed class ElevatorCameraService(ScadaDbContext database, CameraSecrets secrets, CameraVideoOptions options,
    CameraRelaySignal signal, CameraReachability reachability)
{
    public const string Subsystem = "elevator";

    public async Task<ElevatorCameraView[]> ListAsync(bool withSource, CancellationToken token)
    {
        Guid[] elevators = await Elevators().OrderBy(item => item.Name).ThenBy(item => item.Id)
            .Select(item => item.Id).ToArrayAsync(token);
        Dictionary<Guid, ElevatorCamera> saved = await database.Set<ElevatorCamera>().AsNoTracking()
            .ToDictionaryAsync(item => item.EquipmentId, token);
        return [.. elevators.Select(id => View(saved.GetValueOrDefault(id) ?? new ElevatorCamera { EquipmentId = id }, withSource))];
    }

    public async Task<OperationResult> SaveAsync(Guid equipmentId, ElevatorCameraInput input, CancellationToken token)
    {
        ValidationFailure failure = new();
        VideoSource.Check(input.Source, options, failure);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        if (!await Elevators().AnyAsync(item => item.Id == equipmentId, token))
        {
            return OperationResult.Missing;
        }

        ElevatorCamera? camera = await database.Set<ElevatorCamera>().FindAsync([equipmentId], token);
        if ((camera?.Revision ?? 0) != input.Revision)
        {
            return OperationResult.Conflict;
        }

        if (camera is null)
        {
            camera = new ElevatorCamera { EquipmentId = equipmentId };
            database.Add(camera);
        }

        camera.Source.Apply(input.Source!, secrets);
        camera.Revision = input.Revision + 1;
        if (!await DatabaseWrites.TrySaveAsync(database, token))
        {
            return OperationResult.Conflict;
        }

        signal.Changed();
        return OperationResult.Completed(View(camera, true));
    }

    private IQueryable<EquipmentItem> Elevators() =>
        database.Set<EquipmentItem>().AsNoTracking().Where(item => item.SubsystemId == Subsystem);

    private ElevatorCameraView View(ElevatorCamera camera, bool withSource)
    {
        return new ElevatorCameraView(camera.EquipmentId, camera.Revision, camera.Source.Url is not null,
            reachability.Of(camera.EquipmentId), withSource ? camera.Source.View() : null);
    }
}
