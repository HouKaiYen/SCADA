using Scada.Server.Modules.ConfigVersions.ProjectFiles;
using Scada.Server.Modules.ConfigVersions.Snapshots;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Alarms;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.ConfigVersions.Versions;

/// <summary>工程設定版本的儲存、清單、刪除與整份退回，以及把另一台電腦匯出的專案檔匯入成版本。</summary>
internal sealed partial class ConfigVersionService(ScadaDbContext database, ConfigSnapshot snapshot, AlarmRuleRemover alarmRules,
    ScreenPointCache screens, PointQuota quota, IRealtimeUpdates updates, TimeProvider clock, ProjectPasswords passwords, ILogger<ConfigVersionService> logger)
{
    private const int MaxNameLength = 100;
    internal const int MaxNoteLength = 500;
    private const int KeptAutomatic = 20;

    internal sealed record VersionInput(string? Name, string? Note);
    internal sealed record RestorationInput(Guid? VersionId);

    /// <summary>Password 為專案檔密碼；WithoutPasswords 為不帶攝影機密碼匯入。</summary>
    internal sealed record ImportInput(Stream? File, string? Password, bool WithoutPasswords);

    internal sealed record VersionView(Guid Id, string Name, string? Note, string Kind, string SavedBy, DateTime SavedAt,
        bool Compatible);

    public async Task<OperationResult> ListAsync(CancellationToken token)
    {
        Guid[] incompatible = await snapshot.IncompatibleAsync(token);
        return OperationResult.Completed(await database.Set<ConfigVersion>().AsNoTracking()
            .OrderByDescending(item => item.SavedAt).ThenBy(item => item.Id)
            .Select(item => new VersionView(item.Id, item.Name, item.Note, item.Kind, item.SavedBy, item.SavedAt,
                !incompatible.Contains(item.Id))).ToListAsync(token));
    }

    public async Task<OperationResult> CreateAsync(VersionInput input, string user, Action<Guid> saved, CancellationToken token)
    {
        ValidationFailure failure = new();
        string name = input.Name?.Trim() ?? "";
        string note = input.Note?.Trim() ?? "";
        if (name.Length is 0 or > MaxNameLength)
        {
            failure.Add("name", name.Length == 0 ? "名稱不可空白" : $"名稱不可超過 {MaxNameLength} 字");
        }

        if (note.Length > MaxNoteLength)
        {
            failure.Add("note", $"說明不可超過 {MaxNoteLength} 字");
        }

        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        ConfigVersion version = await SaveAsync(name, note.Length == 0 ? null : note, ConfigVersion.Manual, user, token);
        saved(version.Id);
        return OperationResult.Created(ViewOf(version));
    }

    public async Task<OperationResult> DeleteAsync(Guid id, CancellationToken token) =>
        await database.Set<ConfigVersion>().Where(item => item.Id == id).ExecuteDeleteAsync(token) == 0
            ? OperationResult.Missing : OperationResult.Applied;

    /// <summary>整份退回：先自動存下目前狀態，再於單一交易內取代；失敗時目前的設定不變。</summary>
    public async Task<OperationResult> RestoreAsync(RestorationInput input, string user, CancellationToken token)
    {
        var target = await database.Set<ConfigVersion>().AsNoTracking().Where(item => item.Id == input.VersionId)
            .Select(item => new { item.Id, item.Name }).SingleOrDefaultAsync(token);
        if (target is null)
        {
            return OperationResult.Missing;
        }

        if ((await snapshot.IncompatibleAsync(token)).Contains(target.Id))
        {
            return OperationResult.ConflictBecause("incompatible",
                $"「{target.Name}」是由不同版本的軟體儲存，含有目前軟體沒有的設定，或缺少必要的設定，無法還原。");
        }

        ConfigVersion before = await SaveAsync(Shorten($"還原「{target.Name}」之前"), null, ConfigVersion.Automatic, user, token);
        try
        {
            await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
            int used = await quota.BeginAsync(token);
            await snapshot.LockAsync(target.Id, token);
            await alarmRules.RemoveAsync(await snapshot.RemovedAsync("scada_alarm_rules", target.Id, token), token);
            await database.RemoveSamplesAsync(await snapshot.RemovedAsync("scada_points", target.Id, token), token);
            await snapshot.ReplaceAsync(token);
            await snapshot.RestorePasswordsAsync(target.Id, token);
            if (await quota.CheckAsync(used, token) is { } problem)
            {
                await transaction.RollbackAsync(token);
                await DiscardAsync(before);
                return OperationResult.ConflictBecause("pointQuota", $"{problem}目前的設定沒有改變。");
            }
            await transaction.CommitAsync(token);
        }
        catch (PostgresException error)
        {
            LogRestoreFailed(logger, error, target.Id);
            await DiscardAsync(before);
            return OperationResult.ConflictBecause("restoreFailed", error.SqlState is PostgresErrorCodes.LockNotAvailable
                    or PostgresErrorCodes.DeadlockDetected
                ? "設定正在使用中，暫時無法還原；目前的設定沒有改變，請稍後再試。"
                : "存檔內容無法套用，目前的設定沒有改變。");
        }

        await PruneAsync(CancellationToken.None);
        await PublishAsync();
        return OperationResult.Completed(ViewOf(before));
    }

    private async Task<ConfigVersion> SaveAsync(string name, string? note, string kind, string user, CancellationToken token)
    {
        ConfigVersion version = new()
        {
            Id = Guid.NewGuid(),
            Name = name,
            Note = note,
            Kind = kind,
            SavedBy = user,
            SavedAt = clock.GetUtcNow().UtcDateTime,
            Structure = await snapshot.StructureAsync(token)
        };
        await snapshot.SaveAsync(version, token);
        return version;
    }

    /// <summary>設定沒有改變時，不需要留下與目前相同的自動版本。</summary>
    private Task<int> DiscardAsync(ConfigVersion saved) =>
        database.Set<ConfigVersion>().Where(item => item.Id == saved.Id).ExecuteDeleteAsync(CancellationToken.None);

    private async Task PruneAsync(CancellationToken token)
    {
        Guid[] kept = await database.Set<ConfigVersion>().Where(item => item.Kind == ConfigVersion.Automatic)
            .OrderByDescending(item => item.SavedAt).Take(KeptAutomatic).Select(item => item.Id).ToArrayAsync(token);
        await database.Set<ConfigVersion>()
            .Where(item => item.Kind == ConfigVersion.Automatic && !kept.Contains(item.Id)).ExecuteDeleteAsync(token);
    }

    /// <summary>讓其他已開啟的畫面重新讀取；免登入的訪客重新連線，依退回後的公開範圍判斷。</summary>
    private async Task PublishAsync()
    {
        // 直接改寫資料表，不經過內容儲存的攔截器
        screens.Invalidate();
        await alarmRules.PublishAsync();
        await updates.AlarmsChangedAsync();
        await updates.AlarmReactionsChangedAsync();
        await updates.AlarmGroupsChangedAsync();
        updates.DisconnectVisitors();
    }

    internal static VersionView ViewOf(ConfigVersion version) => new(version.Id, version.Name, version.Note, version.Kind,
        version.SavedBy, version.SavedAt, true);

    internal static string Shorten(string name) => name.Length <= MaxNameLength ? name : name[..MaxNameLength];

    [LoggerMessage(Level = LogLevel.Warning, Message = "Restoring configuration version {VersionId} failed; the configuration is unchanged.")]
    private static partial void LogRestoreFailed(ILogger logger, Exception error, Guid versionId);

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
            Name = Shorten(manifest.Name!.Trim()),
            Note = note[..Math.Min(note.Length, MaxNoteLength)],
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
        return OperationResult.Created(ViewOf(version));
    }
}
