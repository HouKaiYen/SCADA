using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.DataImport.PointTable;
using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>草稿與已發布版本的內容。</summary>
internal sealed record InterlockContent(string Name, RuleNode[] Nodes, RuleEdge[] Edges);

/// <summary>
/// 清單與單筆回應。Draft 只給可編輯的帳號；State 為背景工作寫入的即時狀態，停用、未發布或總開關暫停時為空。
/// </summary>
internal sealed record InterlockView(Guid Id, int Revision, string Name, bool Enabled, InterlockContent? Draft,
    InterlockContent? Published, bool HasUnpublishedChanges, string? PausedReason, DateTimeOffset? LastTriggeredAt,
    JsonElement? State);

/// <summary>連動規則的草稿、發布、啟停與刪除；權限由入口檢查。</summary>
internal sealed class InterlockService(ScadaDbContext database, InterlockTargets targets,
    IAutomationAlarms alarms)
{
    private const int MaxName = 80;

    public async Task<IReadOnlyList<InterlockView>> ListAsync(bool withDrafts, string[]? visibleSubsystems,
        CancellationToken token)
    {
        List<EquipmentInterlockRule> rules = await database.Set<EquipmentInterlockRule>().AsNoTracking()
            .OrderBy(rule => rule.Name).ThenBy(rule => rule.Id).ToListAsync(token);
        HashSet<Guid> visible = await targets.VisibleAsync(rules, visibleSubsystems, token);
        return [.. rules.Where(rule => visible.Contains(rule.Id) && (withDrafts || rule.DefinitionJson != null))
            .Select(rule => View(rule, withDrafts))];
    }

    public async Task<OperationResult> GetAsync(Guid id, bool withDrafts, string[]? visibleSubsystems, CancellationToken token)
    {
        EquipmentInterlockRule? rule = await FindAsync(id, token);
        return rule is null || (!withDrafts && rule.DefinitionJson is null)
            || !(await targets.VisibleAsync([rule], visibleSubsystems, token)).Contains(id)
            ? OperationResult.Missing
            : OperationResult.Completed(View(rule, withDrafts));
    }

    public async Task<OperationResult> SaveDraftAsync(Guid id, int revision, JsonElement? definition, CancellationToken token)
    {
        if (id == Guid.Empty || revision < 0 || ReadContent(definition) is not InterlockContent content)
        {
            return OperationResult.Invalid;
        }

        EquipmentInterlockRule? rule = await FindAsync(id, token);
        if ((rule?.Revision ?? 0) != revision)
        {
            return OperationResult.Conflict;
        }

        string draft = WriteDraft(content);
        if (rule is null)
        {
            rule = new EquipmentInterlockRule { Id = id, Name = content.Name, DraftJson = draft, Revision = 1 };
            database.Add(rule);
        }
        else
        {
            rule.Revision++;
            rule.DraftJson = draft;
            // 尚未發布的規則以草稿名稱顯示
            rule.Name = rule.DefinitionJson is null ? content.Name : rule.Name;
        }

        return await SaveAsync(rule, OperationStatus.Completed, token);
    }

    public async Task<OperationResult> PublishAsync(Guid id, int revision, CancellationToken token)
    {
        EquipmentInterlockRule? rule = await FindAsync(id, token);
        if (rule is null)
        {
            return OperationResult.Missing;
        }

        if (rule.Revision != revision)
        {
            return OperationResult.Conflict;
        }

        InterlockContent content = Draft(rule);
        RuleGraph graph = new(content.Nodes, content.Edges);
        List<RuleProblem> problems = RuleValidator.Validate(graph, await targets.ForAsync(graph, token));
        if (problems.Count > 0)
        {
            ValidationFailure failure = new() { Details = problems };
            foreach (RuleProblem problem in problems)
            {
                failure.Add(problem.NodeId is null ? "" : $"nodes.{problem.NodeId}", problem.Text);
            }

            return OperationResult.Rejected(failure);
        }

        rule.Revision++;
        rule.RunVersion++;
        rule.Name = content.Name;
        rule.DefinitionJson = RuleDefinition.Write(graph);
        rule.DraftJson = WriteDraft(content);
        Reset(rule);
        return await SaveAsync(rule, OperationStatus.Created, token);
    }

    public async Task<OperationResult> SetEnabledAsync(Guid id, int revision, bool enabled, string[]? visibleSubsystems,
        CancellationToken token)
    {
        EquipmentInterlockRule? rule = await FindAsync(id, token);
        if (rule is null || !(await targets.VisibleAsync([rule], visibleSubsystems, token)).Contains(id))
        {
            return OperationResult.Missing;
        }

        if (rule.Revision != revision)
        {
            return OperationResult.Conflict;
        }

        if (rule.DefinitionJson is null)
        {
            return OperationResult.Invalid;
        }

        if (rule.Enabled != enabled)
        {
            rule.Revision++;
            rule.RunVersion++;
            rule.Enabled = enabled;
            rule.PausedReason = enabled ? null : rule.PausedReason;
            Reset(rule);
        }

        return await SaveAsync(rule, OperationStatus.Completed, token);
    }

    public async Task<OperationResult> DeleteAsync(Guid id, int revision, CancellationToken token)
    {
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        // 鎖住連動規則：提交前背景工作無法再為它新增警報規則
        EquipmentInterlockRule? rule = await database.Set<EquipmentInterlockRule>()
            .FromSql($"""SELECT * FROM scada_equipment_interlock_rules WHERE "Id" = {id} FOR UPDATE""")
            .SingleOrDefaultAsync(token);
        if (rule is null)
        {
            return OperationResult.Missing;
        }

        if (rule.Revision != revision)
        {
            return OperationResult.Conflict;
        }

        await alarms.RemoveRulesAsync(id, token);
        database.Remove(rule);
        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateConcurrencyException)
        {
            return OperationResult.Conflict;
        }

        await transaction.CommitAsync(token);
        await alarms.PublishRemovedAsync();
        return OperationResult.Applied;
    }

    private async Task<EquipmentInterlockRule?> FindAsync(Guid id, CancellationToken token) =>
        await database.Set<EquipmentInterlockRule>().FindAsync([id], token);

    /// <summary>背景工作直接更新即時狀態，追蹤中的值可能過時，一律標記為修改。</summary>
    private void Reset(EquipmentInterlockRule rule)
    {
        rule.RuntimeStateJson = null;
        database.Entry(rule).Property(item => item.RuntimeStateJson).IsModified = true;
    }

    private async Task<OperationResult> SaveAsync(EquipmentInterlockRule rule, OperationStatus status, CancellationToken token)
    {
        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateException error) when (error is DbUpdateConcurrencyException
            || error.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return OperationResult.Conflict;
        }

        return new OperationResult(status, View(rule, true));
    }

    private static InterlockView View(EquipmentInterlockRule rule, bool withDrafts)
    {
        InterlockContent? published = rule.DefinitionJson is null ? null : Content(rule.Name, rule.ReadGraph());
        InterlockContent draft = Draft(rule);
        bool changed = published is null || draft.Name != published.Name
            || RuleDefinition.Write(new(draft.Nodes, draft.Edges)) != RuleDefinition.Write(new(published.Nodes, published.Edges));
        return new(rule.Id, rule.Revision, rule.Name, rule.Enabled, withDrafts ? draft : null, published, withDrafts && changed,
            rule.PausedReason, rule.LastTriggeredAt,
            rule.Enabled && rule.RuntimeStateJson is not null
                ? JsonSerializer.Deserialize<JsonElement>(rule.RuntimeStateJson) : null);
    }

    private static InterlockContent Content(string name, RuleGraph graph) => new(name, graph.Nodes, graph.Edges);

    /// <summary>沒有草稿的舊規則以已發布內容為草稿。</summary>
    private static InterlockContent Draft(EquipmentInterlockRule rule)
    {
        if (rule.DraftJson is null)
        {
            return Content(rule.Name, rule.ReadGraph());
        }

        using JsonDocument document = JsonDocument.Parse(rule.DraftJson);
        return Content(document.RootElement.GetProperty("name").GetString()!, RuleDefinition.Read(rule.DraftJson));
    }

    private static string WriteDraft(InterlockContent content)
    {
        JsonObject draft = JsonNode.Parse(RuleDefinition.Write(new(content.Nodes, content.Edges)))!.AsObject();
        draft["name"] = content.Name;
        return draft.ToJsonString();
    }

    /// <summary>草稿可以不完整，但須能讀成節點圖；點位識別碼統一寫法，供引用查詢比對。</summary>
    private static InterlockContent? ReadContent(JsonElement? definition)
    {
        if (definition is not { ValueKind: JsonValueKind.Object } body || !body.TryGetProperty("name", out JsonElement title)
            || title.ValueKind != JsonValueKind.String || title.GetString()!.Trim() is not { Length: > 0 and <= MaxName } name
            || RuleDefinition.TryRead(body) is not RuleGraph graph)
        {
            return null;
        }

        return Content(name, graph);
    }
}
