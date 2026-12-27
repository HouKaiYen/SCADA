namespace Scada.Server.Modules.Acquisition.Sampling;

/// <summary>
/// 每輪間隔（毫秒）：一條連線讀完一輪後休息多久。序列線的速度已受鮑率限制，預設不休息；
/// 網路設備預設稍作休息，處理能力較低的設備才來得及回應。
/// </summary>
internal static class RoundPause
{
    public const int Longest = 60_000;
    public const int Network = 100;
    public const int Serial = 0;

    public static int DefaultFor(string transport) => transport == "rtu" ? Serial : Network;

    public static int Validate(int? value, int byDefault, ValidationFailure failure)
    {
        int pause = value ?? byDefault;
        if (pause is < 0 or > Longest)
        {
            failure.Add("roundPauseMs", $"每輪間隔須為 0–{Longest} 毫秒的整數");
        }

        return pause;
    }
}
