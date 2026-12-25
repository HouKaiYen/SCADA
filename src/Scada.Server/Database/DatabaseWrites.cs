using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;

namespace Scada.Server.Database;

internal static class DatabaseWrites
{
    /// <summary>開始交易；呼叫端已在交易中（例如整批匯入）時回傳 null，併入外層交易，由外層決定認可或回滾。</summary>
    public static async Task<IDbContextTransaction?> BeginUnlessNestedAsync(ScadaDbContext database, CancellationToken token) =>
        database.Database.CurrentTransaction is null ? await database.Database.BeginTransactionAsync(token) : null;

    /// <summary>儲存設定；同時有人寫入（修訂號或唯一鍵衝突）或參照對象剛被刪除時回傳 false，由呼叫端回覆衝突。</summary>
    public static async Task<bool> TrySaveAsync(ScadaDbContext database, CancellationToken token)
    {
        try
        {
            await database.SaveChangesAsync(token);
            return true;
        }
        catch (DbUpdateException error) when (error is DbUpdateConcurrencyException
            || error.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.ForeignKeyViolation
            })
        {
            return false;
        }
    }
}
