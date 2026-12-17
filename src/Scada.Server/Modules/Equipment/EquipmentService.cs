using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Equipment;

/// <summary>設備的查詢、新增、修改與刪除。</summary>
internal sealed class EquipmentService(ScadaDbContext database, EquipmentPointStore points)
{
    private const int MaxNameLength = 160;
    private const int MaxIconLength = 64;

    internal sealed record Create(Guid? Id, string? Name, string? SubsystemId, Guid? PageId, string? Icon = null,
        bool ShowBesidePlan = false, bool FirePanel = false);
    internal sealed record Edit(int? Revision, string? Name, string? SubsystemId, Guid? PageId, string? Icon = null,
        bool ShowBesidePlan = false, bool FirePanel = false);
    internal sealed record Error(string Code, string? Field = null);
    internal sealed record Summary(Guid Id, string Name, string SubsystemId, Guid PageId, string? Icon,
        bool ShowBesidePlan, bool FirePanel, int Revision, int PointCount);

    public async Task<OperationResult> ListAsync(string? subsystem, Guid? page, CancellationToken token)
    {
        IQueryable<EquipmentItem> query = database.Set<EquipmentItem>().AsNoTracking();
        if (subsystem is not null)
        {
            query = query.Where(item => item.SubsystemId == subsystem);
        }
        if (page is Guid pageId)
        {
            query = query.Where(item => item.PageId == pageId);
        }

        List<Summary> items = await Summaries(query.OrderBy(item => item.Name)).ToListAsync(token);
        return OperationResult.Completed(items);
    }

    public async Task<OperationResult> CreateAsync(Create input, CancellationToken token)
    {
        if (input.Id == Guid.Empty)
        {
            return OperationResult.Invalid;
        }

        string name = input.Name?.Trim() ?? "";
        List<Error> errors = await ValidateAsync(name, input.SubsystemId, input.PageId, input.Icon, token);
        if (errors.Count > 0)
        {
            return OperationResult.Rejected(new { errors });
        }

        EquipmentItem item = new()
        {
            Id = input.Id ?? Guid.NewGuid(),
            Name = name,
            SubsystemId = input.SubsystemId!,
            PageId = input.PageId!.Value,
            Icon = input.Icon,
            ShowBesidePlan = input.ShowBesidePlan,
            FirePanel = input.FirePanel
        };
        database.Add(item);
        OperationResult? failure = await SaveAsync(token);
        return failure ?? OperationResult.Created(await SummaryAsync(item.Id, token));
    }

    public async Task<OperationResult> UpdateAsync(Guid id, Edit input, CancellationToken token)
    {
        EquipmentItem? item = await database.Set<EquipmentItem>().SingleOrDefaultAsync(entry => entry.Id == id, token);
        if (item is null)
        {
            return OperationResult.Missing;
        }
        if (input.Revision is not int revision)
        {
            return OperationResult.Invalid;
        }
        if (revision != item.Revision || revision == int.MaxValue)
        {
            return OperationResult.Conflict;
        }

        string name = input.Name?.Trim() ?? "";
        List<Error> errors = await ValidateAsync(name, input.SubsystemId, input.PageId, input.Icon, token);
        if (errors.Count > 0)
        {
            return OperationResult.Rejected(new { errors });
        }

        item.Name = name;
        item.SubsystemId = input.SubsystemId!;
        item.PageId = input.PageId!.Value;
        item.Icon = input.Icon;
        item.ShowBesidePlan = input.ShowBesidePlan;
        item.FirePanel = input.FirePanel;
        item.Revision++;
        OperationResult? failure = await SaveAsync(token);
        return failure ?? OperationResult.Completed(await SummaryAsync(id, token));
    }

    public async Task<OperationResult> DeleteAsync(Guid id, CancellationToken token)
    {
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        EquipmentItem? item = await database.Set<EquipmentItem>()
            .FromSql($"SELECT * FROM scada_equipment WHERE id = {id} FOR UPDATE").SingleOrDefaultAsync(token);
        if (item is null)
        {
            return OperationResult.Missing;
        }

        Guid[] pointIds = [.. await database.Set<EquipmentPoint>().Where(point => point.EquipmentId == id)
            .Select(point => point.PointId).ToListAsync(token)];
        await points.RemovePointsAsync(pointIds, token);
        await database.Set<EquipmentItem>().Where(entry => entry.Id == id).ExecuteDeleteAsync(token);
        await transaction.CommitAsync(token);
        return OperationResult.Applied;
    }

    private async Task<List<Error>> ValidateAsync(string name, string? subsystemId, Guid? pageId, string? icon,
        CancellationToken token)
    {
        List<Error> errors = [];
        if (name.Length == 0)
        {
            errors.Add(new Error("blank", "name"));
        }
        else if (name.Length > MaxNameLength)
        {
            errors.Add(new Error("tooLong", "name"));
        }
        if (icon is { Length: 0 or > MaxIconLength })
        {
            errors.Add(new Error("invalidIcon", "icon"));
        }

        SiteSubsystem? subsystem = subsystemId is null ? null
            : await database.Set<SiteSubsystem>().AsNoTracking().SingleOrDefaultAsync(item => item.Id == subsystemId, token);
        if (subsystem is null)
        {
            errors.Add(new Error("unknownSubsystem", "subsystemId"));
        }
        else if (!subsystem.Enabled)
        {
            errors.Add(new Error("subsystemDisabled", "subsystemId"));
        }
        else if (pageId is not Guid page || !await database.Set<SiteSubsystemPage>()
            .AnyAsync(link => link.SubsystemId == subsystemId && link.PageId == page, token))
        {
            errors.Add(new Error("pageNotConfigured", "pageId"));
        }
        return errors;
    }

    private async Task<OperationResult?> SaveAsync(CancellationToken token)
    {
        try
        {
            await database.SaveChangesAsync(token);
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            return OperationResult.Conflict;
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "ux_equipment_name"
        })
        {
            return OperationResult.Rejected(new { errors = new[] { new Error("duplicate", "name") } });
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation
        })
        {
            return OperationResult.Conflict;
        }
    }

    private Task<Summary> SummaryAsync(Guid id, CancellationToken token) =>
        Summaries(database.Set<EquipmentItem>().AsNoTracking().Where(item => item.Id == id)).SingleAsync(token);

    private IQueryable<Summary> Summaries(IQueryable<EquipmentItem> query)
    {
        IQueryable<EquipmentPoint> equipmentPoints = database.Set<EquipmentPoint>();
        return query.Select(item => new Summary(item.Id, item.Name, item.SubsystemId, item.PageId, item.Icon,
            item.ShowBesidePlan, item.FirePanel, item.Revision,
            equipmentPoints.Count(point => point.EquipmentId == item.Id)));
    }
}
