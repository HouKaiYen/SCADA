namespace Scada.Server.Modules.Equipment.AlarmSettings;

/// <summary>警報跳轉目標：page 為子系統的頁面（不使用頁面的子系統 PageId 為空），locate 為警報位置與攝影機畫面。</summary>
internal sealed record AlarmTarget(string? Kind, string? SubsystemId = null, Guid? PageId = null)
{
    public const string Page = "page";
    public const string Locate = "locate";
}

/// <summary>警報位置畫面的攝影機手動調整；攝影機刪除後的識別碼留著，畫面忽略。</summary>
internal sealed record AlarmCameras(string[]? Include, string[]? Exclude)
{
    private const int MaxCameras = 200;
    private const int MaxIdLength = 64;

    public bool IsValid() => Include is not null && Exclude is not null
        && Include.Length + Exclude.Length <= MaxCameras
        && Include.Concat(Exclude).All(id => id is { Length: > 0 and <= MaxIdLength })
        && Include.Concat(Exclude).Distinct().Count() == Include.Length + Exclude.Length;
}
