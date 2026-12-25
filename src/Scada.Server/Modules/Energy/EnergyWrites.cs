using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Modules.Energy;

internal static class EnergyWrites
{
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
