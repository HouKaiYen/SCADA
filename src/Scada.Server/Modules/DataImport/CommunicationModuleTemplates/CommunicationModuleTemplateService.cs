using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Modules.DataImport.CommunicationModuleTemplates;

internal sealed class CommunicationModuleTemplateService(ScadaDbContext database)
{
    private static OperationResult NameTaken => OperationResult.ConflictBecause("nameTaken", "已有相同名稱的通訊模組設定檔");

    public async Task<CommunicationModuleTemplateView[]> ListAsync(CancellationToken token) =>
        [.. (await database.Set<CommunicationModuleTemplate>().AsNoTracking().OrderBy(item => item.Name)
            .ToListAsync(token)).Select(View)];

    public async Task<OperationResult> SaveAsync(Guid id, CommunicationModuleTemplateInput input, CancellationToken token)
    {
        ValidationFailure failure = CommunicationModuleTemplateRules.Validate(id, input);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        CommunicationModuleTemplate? item = await database.Set<CommunicationModuleTemplate>().FindAsync([id], token);
        if ((item?.Revision ?? 0) != input.Revision)
        {
            return OperationResult.Conflict;
        }

        string name = input.Name!.Trim();
        if (await database.Set<CommunicationModuleTemplate>().AnyAsync(other => other.Id != id && other.Name == name, token))
        {
            return NameTaken;
        }

        if (item is null)
        {
            item = new CommunicationModuleTemplate { Id = id, Name = name, Protocol = input.Protocol! };
            database.Add(item);
        }

        item.Revision++;
        item.Name = name;
        item.Protocol = input.Protocol!;
        item.RegisterBlock = input.Protocol == "modbus" ? input.RegisterBlock : null;
        item.CoilBlock = input.Protocol == "modbus" ? input.CoilBlock : null;
        item.RoundPauseMs = input.Protocol == "bacnet" ? input.RoundPauseMs : null;
        item.Addresses = JsonSerializer.Serialize(input.Addresses!);
        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateConcurrencyException)
        {
            return OperationResult.Conflict;
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation
        } violation)
        {
            return violation.ConstraintName == CommunicationModuleTemplateConfiguration.UniqueName
                ? NameTaken : OperationResult.Conflict;
        }
        return OperationResult.Completed(View(item));
    }

    public async Task<OperationResult> DeleteAsync(Guid id, int revision, CancellationToken token)
    {
        CommunicationModuleTemplate? item = await database.Set<CommunicationModuleTemplate>().FindAsync([id], token);
        if (item is null)
        {
            return OperationResult.Missing;
        }
        if (item.Revision != revision)
        {
            return OperationResult.Conflict;
        }

        database.Remove(item);
        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateConcurrencyException)
        {
            return OperationResult.Conflict;
        }
        return OperationResult.Applied;
    }

    private static CommunicationModuleTemplateView View(CommunicationModuleTemplate item) =>
        new(item.Id, item.Revision, item.Name, item.Protocol, item.RegisterBlock, item.CoilBlock, item.RoundPauseMs,
            JsonSerializer.Deserialize<CommunicationModuleTemplateAddress[]>(item.Addresses) ?? []);
}
