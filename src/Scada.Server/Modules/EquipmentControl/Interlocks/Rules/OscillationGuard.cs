namespace Scada.Server.Modules.EquipmentControl.Interlocks.Rules;

/// <summary>震盪保護：同一規則 1 分鐘內最多執行 10 次，只在記憶體累計。</summary>
internal sealed class OscillationGuard
{
    private const int Limit = 10;
    private static readonly TimeSpan Window = TimeSpan.FromMinutes(1);
    private readonly Queue<DateTimeOffset> executed = new();

    /// <summary>記錄一次執行；超過上限時不記錄並回傳 false。</summary>
    public bool TryRecord(DateTimeOffset now)
    {
        while (executed.TryPeek(out DateTimeOffset oldest) && now - oldest >= Window)
        {
            executed.Dequeue();
        }

        if (executed.Count >= Limit)
        {
            return false;
        }

        executed.Enqueue(now);
        return true;
    }
}
