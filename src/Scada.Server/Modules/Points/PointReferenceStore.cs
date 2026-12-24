using System.Security.Claims;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Reliability;

namespace Scada.Server.Modules.Points;

internal sealed class PointReferenceStore(ScadaDbContext database, RoleAccess access, IConfiguration configuration)
{
    private sealed record Reference(string Kind, string ResourceId, string Use, DateTime? EffectiveAt = null);

    public async Task<OperationResult> ReadAsync(Guid id, ClaimsPrincipal principal, CancellationToken token)
    {
        if (!await database.Set<Point>().AnyAsync(point => point.Id == id, token))
        {
            return OperationResult.Missing;
        }

        string[]? visiblePages = await access.VisiblePagesAsync(principal, token);
        string graphicPattern = JsonSerializer.Serialize(new[] { new { pointId = id } });
        IQueryable<GraphicPage> pages = database.Set<GraphicPage>();
        if (visiblePages is not null)
        {
            pages = pages.Where(page => visiblePages.Contains(page.Slug));
        }
        List<string> graphics = await pages.Where(page => EF.Functions.JsonContains(page.Layout, graphicPattern))
            .Select(page => page.Slug).ToListAsync(token);
        List<Guid> alarms = await database.Set<AlarmSource>().Where(source => source.PointId == id)
            .Select(source => source.RuleId).ToListAsync(token);
        List<ReliabilityBinding> bindings = await database.Set<ReliabilityBinding>().AsNoTracking()
            .Where(binding => binding.OperatingPointId == id || binding.FaultPointId == id).ToListAsync(token);

        List<Reference> references = [];
        references.AddRange(graphics.Select(slug => new Reference("graphicPage", slug, "placement")));
        references.AddRange(alarms.Select(ruleId => new Reference("alarmRule", ruleId.ToString(), "source")));
        references.AddRange(bindings.Where(binding => binding.OperatingPointId == id)
            .Select(binding => new Reference("reliability", binding.DeviceId.ToString(), "operating", binding.EffectiveAt)));
        references.AddRange(bindings.Where(binding => binding.FaultPointId == id)
            .Select(binding => new Reference("reliability", binding.DeviceId.ToString(), "fault", binding.EffectiveAt)));
        await AddControlReferencesAsync(id, references, token);

        return OperationResult.Completed(new
        {
            pointId = id,
            references = references.OrderBy(item => item.Kind, StringComparer.Ordinal)
                .ThenBy(item => item.ResourceId, StringComparer.Ordinal).ThenBy(item => item.Use, StringComparer.Ordinal)
                .ThenBy(item => item.EffectiveAt).ToArray()
        });
    }

    private async Task AddControlReferencesAsync(Guid id, List<Reference> references, CancellationToken token)
    {
        string conditions = JsonSerializer.Serialize(new { Conditions = new[] { new { PointId = id } } });
        string actions = JsonSerializer.Serialize(new { Actions = new[] { new { PointId = id } } });
        // 節點圖（v2）的引用：點位節點與點位警報節點是條件，動作節點是動作
        string pointNode = JsonSerializer.Serialize(new { nodes = new[] { new { config = new { kind = "point", pointId = id } } } });
        string alarmNode = JsonSerializer.Serialize(
            new { nodes = new[] { new { config = new { kind = "alarm", source = "point", id } } } });
        string actionNode = JsonSerializer.Serialize(new { nodes = new[] { new { config = new { kind = "action", pointId = id } } } });
        var matched = database.Set<EquipmentInterlockRule>().Select(rule => new
        {
            rule.Id,
            // 草稿與已發布版本的引用都列出；未發布或沒有草稿的欄位為 NULL，須先排除
            Condition = (rule.DefinitionJson != null && (EF.Functions.JsonContains(rule.DefinitionJson, conditions)
                    || EF.Functions.JsonContains(rule.DefinitionJson, pointNode)
                    || EF.Functions.JsonContains(rule.DefinitionJson, alarmNode)))
                || (rule.DraftJson != null && (EF.Functions.JsonContains(rule.DraftJson, pointNode)
                    || EF.Functions.JsonContains(rule.DraftJson, alarmNode))),
            Action = (rule.DefinitionJson != null && (EF.Functions.JsonContains(rule.DefinitionJson, actions)
                    || EF.Functions.JsonContains(rule.DefinitionJson, actionNode)))
                || (rule.DraftJson != null && EF.Functions.JsonContains(rule.DraftJson, actionNode))
        });
        List<InterlockReference> interlocks = await matched.Where(rule => rule.Condition || rule.Action)
            .Select(rule => new InterlockReference(rule.Id, rule.Condition, rule.Action)).ToListAsync(token);

        references.AddRange(interlocks.Where(rule => rule.Condition)
            .Select(rule => new Reference("interlock", rule.Id.ToString(), "condition")));
        references.AddRange(interlocks.Where(rule => rule.Action)
            .Select(rule => new Reference("interlock", rule.Id.ToString(), "action")));

        string targets = JsonSerializer.Serialize(new { targets = new[] { new { pointId = id } } });
        List<ScheduleReference> schedules = await database.Set<ManagedSchedule>()
            .Where(item => EF.Functions.JsonContains(item.Draft, targets)
                || (item.Published != null && EF.Functions.JsonContains(item.Published, targets)))
            .Select(item => new ScheduleReference(item.Id, EF.Functions.JsonContains(item.Draft, targets),
                item.Published != null && EF.Functions.JsonContains(item.Published, targets))).ToListAsync(token);
        references.AddRange(schedules.Where(item => item.Draft)
            .Select(item => new Reference("managedSchedule", item.Id.ToString(), "draft")));
        references.AddRange(schedules.Where(item => item.Published)
            .Select(item => new Reference("managedSchedule", item.Id.ToString(), "published")));

        references.AddRange(configuration.GetSection("EquipmentControl:Schedules").GetChildren()
            .Where(item => Guid.TryParse(item["PointId"], out Guid pointId) && pointId == id)
            .Select(item => new Reference("configuredSchedule", item.Key, "target")));
        references.AddRange(configuration.GetSection("EquipmentControl:Points").GetChildren()
            .Where(item => Guid.TryParse(item["FeedbackPointId"], out Guid pointId) && pointId == id)
            .Select(item => new Reference("controlPoint", item.Key, "feedback")));
    }

    private sealed record InterlockReference(Guid Id, bool Condition, bool Action);
    private sealed record ScheduleReference(Guid Id, bool Draft, bool Published);
}
