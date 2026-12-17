using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Modules.Site;

/// <summary>案場頁面與子系統配置的讀取與整份替換。</summary>
internal sealed class SiteConfigurationService(ScadaDbContext database)
{
    /// <summary>合法子系統代碼，順序與前端 preview-subsystems.ts 一致。</summary>
    public static readonly string[] SubsystemIds =
    [
        "hvac", "power", "energy", "lighting", "intercom", "ventilation", "water", "safety", "fire", "parking",
        "elevator", "surveillance", "access"
    ];

    private const int MaxPages = 1000;
    private const int MaxNameLength = 64;

    internal sealed record PageInput(Guid? Id, string? Name);
    internal sealed record SubsystemInput(string? Id, bool? Enabled, Guid[]? PageIds);
    internal sealed record Edit(int? Revision, PageInput[]? Pages, SubsystemInput[]? Subsystems);
    internal sealed record Error(string Target, string? Id, string Code, string[]? Subsystems = null);

    private sealed record Plan(SitePage[] Pages, SiteSubsystem[] Subsystems, SiteSubsystemPage[] Links);

    public async Task<OperationResult> GetAsync(CancellationToken token) =>
        OperationResult.Completed(await ReadAsync(token));

    public async Task<OperationResult> SaveAsync(Edit input, CancellationToken token)
    {
        if (input.Revision is not int revision || input.Pages is not { Length: <= MaxPages } pages
            || input.Subsystems is not { } subsystems || pages.Any(page => page?.Id is null || page.Id == Guid.Empty)
            || subsystems.Any(item => item is null || item.Enabled is null || item.PageIds is null))
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        int current = await database.Database
            .SqlQuery<int>($"SELECT revision AS \"Value\" FROM site_configuration WHERE singleton FOR UPDATE")
            .SingleAsync(token);
        if (current != revision || revision == int.MaxValue)
        {
            return OperationResult.Conflict;
        }

        List<SiteSubsystemPage> existingLinks = await database.Set<SiteSubsystemPage>().ToListAsync(token);
        HashSet<Guid> existingPages = [.. await database.Set<SitePage>().Select(page => page.Id).ToListAsync(token)];
        List<Error> errors = Validate(pages, subsystems, existingPages);
        if (errors.Count > 0)
        {
            return OperationResult.Rejected(new { errors });
        }

        Plan plan = ToPlan(pages, subsystems);
        try
        {
            await ReplaceAsync(plan, existingLinks, token);
            await database.Set<SiteConfiguration>().ExecuteUpdateAsync(
                update => update.SetProperty(item => item.Revision, revision + 1), token);
            await transaction.CommitAsync(token);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.RestrictViolation or PostgresErrorCodes.ForeignKeyViolation
        })
        {
            // 子系統頁面仍有設備時由資料庫拒絕；回傳受影響設備屬於後續任務。
            return OperationResult.Rejected(new { errors = new[] { new Error("configuration", null, "inUse") } });
        }

        database.ChangeTracker.Clear();
        return OperationResult.Completed(await ReadAsync(token));
    }

    private static List<Error> Validate(PageInput[] pages, SubsystemInput[] subsystems, HashSet<Guid> existingPages)
    {
        List<Error> errors = [];
        HashSet<Guid> pageIds = [];
        HashSet<string> names = new(StringComparer.OrdinalIgnoreCase);
        foreach (PageInput page in pages)
        {
            string id = page.Id!.Value.ToString();
            string name = page.Name?.Trim() ?? "";
            if (!pageIds.Add(page.Id.Value))
            {
                errors.Add(new Error("page", id, "duplicateId"));
            }
            if (name.Length == 0)
            {
                errors.Add(new Error("page", id, "blank"));
            }
            else if (name.Length > MaxNameLength)
            {
                errors.Add(new Error("page", id, "tooLong"));
            }
            else if (!names.Add(name.ToLowerInvariant()))
            {
                errors.Add(new Error("page", id, "duplicate"));
            }
        }

        Dictionary<Guid, List<string>> removedInUse = [];
        HashSet<string> seen = [];
        foreach (SubsystemInput subsystem in subsystems)
        {
            string? id = subsystem.Id;
            if (id is null || !SubsystemIds.Contains(id))
            {
                errors.Add(new Error("subsystem", id, "unknownSubsystem"));
                continue;
            }
            if (!seen.Add(id))
            {
                errors.Add(new Error("subsystem", id, "duplicateSubsystem"));
            }
            if (subsystem.Enabled == true && subsystem.PageIds!.Length == 0)
            {
                errors.Add(new Error("subsystem", id, "noPages"));
            }
            foreach (Guid pageId in subsystem.PageIds!.Distinct().Where(pageId => !pageIds.Contains(pageId)))
            {
                if (existingPages.Contains(pageId))
                {
                    removedInUse.TryAdd(pageId, []);
                    removedInUse[pageId].Add(id);
                }
                else
                {
                    errors.Add(new Error("subsystem", id, "unknownPage"));
                }
            }
        }

        errors.AddRange(removedInUse.Select(item => new Error("page", item.Key.ToString(), "inUse",
            [.. SubsystemIds.Where(item.Value.Contains)])));
        return errors;
    }

    private static Plan ToPlan(PageInput[] pages, SubsystemInput[] subsystems)
    {
        SitePage[] sitePages = [.. pages.Select((page, index) => new SitePage(page.Id!.Value, page.Name!.Trim(), index))];
        SiteSubsystem[] siteSubsystems = [.. subsystems.Select(item => new SiteSubsystem(item.Id!, item.Enabled!.Value))];
        SiteSubsystemPage[] links = [.. subsystems.SelectMany(item => item.PageIds!.Distinct()
            .Select(pageId => new SiteSubsystemPage(item.Id!, pageId)))];
        return new Plan(sitePages, siteSubsystems, links);
    }

    private async Task ReplaceAsync(Plan plan, List<SiteSubsystemPage> existingLinks, CancellationToken token)
    {
        HashSet<SiteSubsystemPage> wanted = [.. plan.Links];
        database.RemoveRange(existingLinks.Where(link => !wanted.Contains(link)));
        await database.SaveChangesAsync(token);

        Guid[] keptIds = [.. plan.Pages.Select(page => page.Id)];
        await database.Set<SitePage>().Where(page => !keptIds.Contains(page.Id)).ExecuteDeleteAsync(token);
        // 先把保留的頁面改成以識別碼命名，避免互換名稱時暫時違反名稱唯一索引。
        await database.Set<SitePage>().ExecuteUpdateAsync(
            update => update.SetProperty(page => page.Name, page => page.Id.ToString()), token);
        List<SitePage> stored = await database.Set<SitePage>().ToListAsync(token);
        foreach (SitePage page in plan.Pages)
        {
            SitePage? row = stored.Find(item => item.Id == page.Id);
            if (row is null)
            {
                database.Add(page);
            }
            else
            {
                database.Entry(row).CurrentValues.SetValues(page);
            }
        }

        List<SiteSubsystem> subsystems = await database.Set<SiteSubsystem>().ToListAsync(token);
        foreach (string id in SubsystemIds)
        {
            SiteSubsystem desired = plan.Subsystems.FirstOrDefault(item => item.Id == id) ?? new SiteSubsystem(id, false);
            SiteSubsystem? row = subsystems.Find(item => item.Id == id);
            if (row is null)
            {
                database.Add(desired);
            }
            else
            {
                database.Entry(row).CurrentValues.SetValues(desired);
            }
        }
        await database.SaveChangesAsync(token);

        HashSet<SiteSubsystemPage> kept = [.. existingLinks.Where(wanted.Contains)];
        database.AddRange(plan.Links.Where(link => !kept.Contains(link)));
        await database.SaveChangesAsync(token);
    }

    private async Task<object> ReadAsync(CancellationToken token)
    {
        int revision = await database.Set<SiteConfiguration>().AsNoTracking().Select(item => item.Revision)
            .SingleAsync(token);
        List<SitePage> pages = await database.Set<SitePage>().AsNoTracking().OrderBy(page => page.SortOrder)
            .ToListAsync(token);
        Dictionary<string, bool> enabled = await database.Set<SiteSubsystem>().AsNoTracking()
            .ToDictionaryAsync(item => item.Id, item => item.Enabled, token);
        Dictionary<Guid, int> order = pages.Select((page, index) => (page.Id, index)).ToDictionary();
        ILookup<string, Guid> links = (await database.Set<SiteSubsystemPage>().AsNoTracking().ToListAsync(token))
            .ToLookup(link => link.SubsystemId, link => link.PageId);
        return new
        {
            revision,
            pages = pages.Select(page => new { page.Id, page.Name }),
            subsystems = SubsystemIds.Select(id => new
            {
                id,
                enabled = enabled.GetValueOrDefault(id),
                pageIds = links[id].OrderBy(pageId => order.GetValueOrDefault(pageId))
            })
        };
    }
}
