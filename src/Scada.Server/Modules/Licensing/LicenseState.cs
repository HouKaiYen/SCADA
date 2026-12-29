using Scada.Server.Modules.Licensing.LicenseFiles;
using Scada.Server.Modules.Licensing.UsbDrives;

namespace Scada.Server.Modules.Licensing;

/// <summary>給其他模組顯示的授權與試用摘要；沒有有效授權時 PointLimit 為 null，不在試用或不限時間時 TrialSeconds 為 null。</summary>
internal sealed record LicenseSummary(bool IsTrial, int? TrialSeconds, int UsedPoints, int? PointLimit);

/// <summary>
/// 目前的授權狀態。Grant 為採用中的授權，沒有或隨身碟移除超過 72 小時時為 null；
/// ForeignLicense 表示讀到授權檔，但它綁定的隨身碟沒有插著。
/// </summary>
internal sealed record LicenseState(LicenseGrant? Grant, bool DrivePresent, TimeSpan GraceLeft, bool Expired,
    bool ForeignLicense, IReadOnlyList<UsbDrive> Drives, int UsedPoints)
{
    public static readonly LicenseState None = new(null, false, TimeSpan.Zero, false, false, [], 0);

    /// <summary>沒有有效授權，或已啟用的點數超過授權上限。</summary>
    public bool IsTrial => Grant is null || UsedPoints > Grant.PointLimit;
}
