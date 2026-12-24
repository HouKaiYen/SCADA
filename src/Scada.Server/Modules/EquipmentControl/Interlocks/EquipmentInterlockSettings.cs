using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using System.Text.Json;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

internal sealed class EquipmentInterlockSettings(ScadaDbContext database, IConfiguration configuration)
{
    public async Task<OperationResult> GetAsync(Guid id, CancellationToken token)
    {
        EquipmentInterlockRule? rule = await database.Set<EquipmentInterlockRule>().FindAsync([id], token);
        return rule is null ? OperationResult.Missing : Describe(rule);
    }

    public async Task<OperationResult> SaveAsync(Guid id, int revision, bool enabled, InterlockDefinition? definition,
        CancellationToken token)
    {
        if (id == Guid.Empty || revision < 0 || definition?.Conditions is not { Length: > 0 and <= 64 } conditions
            || definition.Actions is not { Length: > 0 and <= 64 } actions
            || conditions.Any(condition => condition is null || !double.IsFinite(condition.Value)
                || !EquipmentInterlockEvaluation.IsComparison(condition.Comparison))
            || actions.Any(action => action is null || !double.IsFinite(action.Value)
                || !configuration.GetValue<bool>($"EquipmentControl:Points:{action.PointId}:Writable"))
            || actions.Select(action => action.PointId).Distinct().Count() != actions.Length)
        {
            return OperationResult.Invalid;
        }

        Guid[] ids = conditions.Select(condition => condition.PointId)
            .Concat(actions.Select(action => action.PointId)).Distinct().ToArray();
        if (await database.Set<Point>().CountAsync(point => ids.Contains(point.Id), token) != ids.Length)
        {
            return OperationResult.Invalid;
        }

        EquipmentInterlockRule? rule = await database.Set<EquipmentInterlockRule>().FindAsync([id], token);
        if ((rule?.Revision ?? 0) != revision)
        {
            return OperationResult.Conflict;
        }

        string json = JsonSerializer.Serialize(definition);
        if (rule is null)
        {
            rule = new EquipmentInterlockRule
            {
                Id = id,
                Name = "連動 " + id.ToString()[..8],
                DefinitionJson = json,
                Enabled = enabled,
                Revision = 1
            };
            database.Add(rule);
        }
        else
        {
            rule.Revision++;
            rule.Enabled = enabled;
            rule.PausedReason = enabled ? null : rule.PausedReason;
            // 背景工作直接更新即時狀態，追蹤中的值可能過時
            rule.RuntimeStateJson = null;
            database.Entry(rule).Property(item => item.RuntimeStateJson).IsModified = true;
            rule.DefinitionJson = json;
        }

        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateException error) when (error is DbUpdateConcurrencyException
            || error.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return OperationResult.Conflict;
        }

        return Describe(rule);
    }

    private static OperationResult Describe(EquipmentInterlockRule rule) =>
        OperationResult.Completed(new { rule.Id, rule.Revision, rule.Enabled, Definition = rule.ReadDefinition() });
}
