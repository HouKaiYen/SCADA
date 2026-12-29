using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Tests.Database;

/// <summary>多個測試共用的資料庫：測試會平行執行，同時遷移舊的資料庫會互相搶著建立資料表，因此一次只由一個測試遷移。</summary>
internal static class SharedDatabase
{
    private static readonly SemaphoreSlim gate = new(1, 1);

    public static async Task MigrateAsync(ScadaDbContext database, CancellationToken token = default)
    {
        await gate.WaitAsync(token);
        try
        {
            await database.Database.MigrateAsync(token);
        }
        finally
        {
            gate.Release();
        }
    }
}
