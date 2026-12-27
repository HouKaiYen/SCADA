using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.ConfigVersions;

/// <summary>把另一台電腦匯出的專案檔匯入成一個版本。</summary>
internal sealed class ProjectImportService(ScadaDbContext database, ConfigSnapshot snapshot, ProjectPasswords passwords,
    TimeProvider clock)
{
    /// <summary>Password 為專案檔密碼；WithoutPasswords 為不帶攝影機密碼匯入。</summary>
    internal sealed record ImportInput(Stream? File, string? Password, bool WithoutPasswords);

    /// <summary>把專案檔匯入成一個版本；不影響目前的設定，要套用時再退回。saved 收到新版本的識別碼。</summary>
    public async Task<OperationResult> ImportAsync(ImportInput input, string user, Action<Guid> saved, CancellationToken token)
    {
        DateTimeOffset now = clock.GetUtcNow();
        if (input.File is null || await ProjectFile.ReadAsync(input.File, await snapshot.StructureAsync(token), now, token) is not { } project)
        {
            ValidationFailure failure = new();
            failure.Add("file", "這不是專案檔，或檔案已損壞、不完整。");
            return OperationResult.Rejected(failure);
        }

        string? cameraPasswords = null;
        if (project.CameraPasswords is { } sealedPasswords && !input.WithoutPasswords)
        {
            cameraPasswords = string.IsNullOrEmpty(input.Password) ? null
                : passwords.Open(sealedPasswords, input.Password, project.ContentHash);
            if (cameraPasswords is null)
            {
                ValidationFailure failure = new();
                failure.Add("password", string.IsNullOrEmpty(input.Password)
                    ? "這個專案檔含攝影機密碼，請輸入匯出時設定的專案檔密碼。" : "專案檔密碼不正確。");
                return OperationResult.Rejected(failure);
            }
        }

        ProjectFile.Manifest manifest = project.Manifest;
        string note = $"由專案檔匯入，原存檔由 {manifest.SavedBy} 於 {manifest.SavedAt.ToLocalTime():yyyy/MM/dd HH:mm} 儲存。{manifest.Note}";
        ConfigVersion version = new()
        {
            Id = Guid.NewGuid(),
            Name = ConfigVersionService.Shorten(manifest.Name!.Trim()),
            Note = note[..Math.Min(note.Length, ConfigVersionService.MaxNoteLength)],
            Kind = ConfigVersion.Manual,
            SavedBy = user,
            SavedAt = now.UtcDateTime,
            Structure = manifest.Structure!,
            Content = project.Content,
            CameraPasswords = cameraPasswords
        };
        Guid[] plans = [.. project.Plans.Select(plan => plan.Id)];
        Guid[] stored = await database.Set<SitePlan>().Where(plan => plans.Contains(plan.Id)).Select(plan => plan.Id).ToArrayAsync(token);
        database.Add(version);
        database.AddRange(project.Plans.Where(plan => !stored.Contains(plan.Id)));
        database.AddRange(plans.Select(plan => new ConfigVersionPlan(version.Id, plan)));
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        await database.SaveChangesAsync(token);
        database.ChangeTracker.Clear();
        if ((await snapshot.IncompatibleAsync(token)).Contains(version.Id))
        {
            // 不提交交易，版本與圖檔都不會留下
            return OperationResult.ConflictBecause("incompatible",
                "這個專案檔含有目前軟體沒有的設定，或缺少必要的設定，無法匯入。請先把這台的軟體更新到與匯出時相同或更新的版本。");
        }

        await transaction.CommitAsync(token);
        saved(version.Id);
        return OperationResult.Created(ConfigVersionService.ViewOf(version));
    }
}
