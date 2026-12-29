using Scada.Server.Modules.Points;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Alarms.Reactions;

/// <summary>警報反應的讀取與整份替換。</summary>
internal sealed class AlarmReactionService(ScadaDbContext database, IRealtimeUpdates updates)
{
    private static readonly string[] Sounds = ["none", "once", "repeat"];

    internal sealed record Input(string? Level, bool? Popup, string? Sound, bool? Jump);
    internal sealed record Edit(int? Revision, Input[]? Reactions);
    internal sealed record View(int Revision, AlarmReaction[] Reactions);

    public async Task<OperationResult> GetAsync(CancellationToken token) =>
        OperationResult.Completed(await ReadAsync(token));

    public async Task<OperationResult> SaveAsync(Edit input, CancellationToken token)
    {
        string[] levels = AlarmLevels.All;
        if (input.Revision is not int revision || input.Reactions is not { } reactions
            || reactions.Length != levels.Length
            || reactions.Any(item => item is not { Popup: not null, Jump: not null } || !Sounds.Contains(item.Sound))
            || levels.Any(level => reactions.All(item => item.Level != level)))
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        int current = await database.Database
            .SqlQuery<int>($"SELECT revision AS \"Value\" FROM scada_alarm_reaction_revision WHERE singleton FOR UPDATE")
            .SingleAsync(token);
        if (current != revision || revision == int.MaxValue)
        {
            return OperationResult.Conflict;
        }

        foreach (AlarmReaction stored in await database.Set<AlarmReaction>().ToListAsync(token))
        {
            Input next = reactions.Single(item => item.Level == stored.Level);
            (stored.Popup, stored.Sound, stored.Jump) = (next.Popup!.Value, next.Sound!, next.Jump!.Value);
        }
        await database.SaveChangesAsync(token);
        await database.Set<AlarmReactionRevision>().ExecuteUpdateAsync(
            update => update.SetProperty(item => item.Revision, revision + 1), token);
        await transaction.CommitAsync(token);
        await updates.AlarmReactionsChangedAsync();
        return OperationResult.Completed(await ReadAsync(token));
    }

    private async Task<View> ReadAsync(CancellationToken token)
    {
        // 版本先讀：之間有人儲存時版本偏舊，以此版本送出會得到 409 而不是覆蓋
        int revision = await database.Set<AlarmReactionRevision>().Select(item => item.Revision).SingleAsync(token);
        AlarmReaction[] stored = await database.Set<AlarmReaction>().AsNoTracking().ToArrayAsync(token);
        return new View(revision, [.. stored.OrderBy(item => Array.IndexOf(AlarmLevels.All, item.Level))]);
    }
}
