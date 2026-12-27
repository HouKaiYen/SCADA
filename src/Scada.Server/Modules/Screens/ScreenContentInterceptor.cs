using Scada.Server.Modules.Realtime;
using System.Data.Common;
using System.Runtime.CompilerServices;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Screens;

/// <summary>
/// 畫面內容（頁面、子系統頁面、設備、設備點位、圖控版面、警報開關狀態與排程）經 EF Core 儲存後清除畫面點位快取；
/// 在交易中儲存時等交易提交後才清除，避免其他請求在提交前重新快取舊內容。
/// 批次刪除（ExecuteDelete）不經過這裡：刪除點位只會讓快取多出不再有讀值的點位，不影響推送。
/// </summary>
internal sealed class ScreenContentInterceptor(ScreenPointCache cache) : DbTransactionInterceptor, ISaveChangesInterceptor
{
    private static readonly Type[] ContentTypes =
        [typeof(SitePage), typeof(SiteSubsystemPage), typeof(EquipmentItem), typeof(EquipmentPoint), typeof(GraphicPage),
            typeof(EquipmentPlacement), typeof(PointPlacement), typeof(PointArming), typeof(ManagedSchedule)];

    private readonly ConditionalWeakTable<DbContext, object> pending = [];

    public InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        Track(eventData.Context);
        return result;
    }

    public ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData,
        InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        Track(eventData.Context);
        return ValueTask.FromResult(result);
    }

    public int SavedChanges(SaveChangesCompletedEventData eventData, int result)
    {
        Saved(eventData.Context);
        return result;
    }

    public ValueTask<int> SavedChangesAsync(SaveChangesCompletedEventData eventData, int result,
        CancellationToken cancellationToken = default)
    {
        Saved(eventData.Context);
        return ValueTask.FromResult(result);
    }

    public void SaveChangesFailed(DbContextErrorEventData eventData) => Forget(eventData.Context);

    public Task SaveChangesFailedAsync(DbContextErrorEventData eventData, CancellationToken cancellationToken = default)
    {
        Forget(eventData.Context);
        return Task.CompletedTask;
    }

    public override void TransactionCommitted(DbTransaction transaction, TransactionEndEventData eventData) =>
        Flush(eventData.Context);

    public override Task TransactionCommittedAsync(DbTransaction transaction, TransactionEndEventData eventData,
        CancellationToken cancellationToken = default)
    {
        Flush(eventData.Context);
        return Task.CompletedTask;
    }

    public override void TransactionRolledBack(DbTransaction transaction, TransactionEndEventData eventData) =>
        Forget(eventData.Context);

    public override Task TransactionRolledBackAsync(DbTransaction transaction, TransactionEndEventData eventData,
        CancellationToken cancellationToken = default)
    {
        Forget(eventData.Context);
        return Task.CompletedTask;
    }

    private void Track(DbContext? context)
    {
        if (context is not null && context.ChangeTracker.Entries().Any(entry =>
                entry.State is EntityState.Added or EntityState.Modified or EntityState.Deleted
                && ContentTypes.Contains(entry.Metadata.ClrType)))
        {
            pending.AddOrUpdate(context, true);
        }
    }

    private void Saved(DbContext? context)
    {
        if (context?.Database.CurrentTransaction is null)
        {
            Flush(context);
        }
    }

    private void Flush(DbContext? context)
    {
        if (context is not null && pending.Remove(context))
        {
            cache.Invalidate();
        }
    }

    private void Forget(DbContext? context)
    {
        if (context is not null)
        {
            pending.Remove(context);
        }
    }
}
