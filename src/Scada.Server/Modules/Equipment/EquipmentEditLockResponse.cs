using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;

namespace Scada.Server.Modules.Equipment;

/// <summary>設備編輯登記的 HTTP 回應與請求來源：分頁代號取自標頭，被他人持有時回 409 lockedByOther。</summary>
internal static class EquipmentEditLockResponse
{
    public const string ClientHeader = "X-Client-Id";

    public static string ClientOf(this HttpRequest request) =>
        request.Headers[ClientHeader].FirstOrDefault()?.Trim() ?? "";

    public static IResult Held(EditLock holder) => Results.Ok(Describe(holder));

    public static IResult LockedBy(EditLock holder) => OperationResponse.Conflict(new ConflictInfo(
        "lockedByOther", $"「{holder.User}」正在編輯此設備，請等對方完成。", Describe(holder)));

    public static object Describe(EditLock item) =>
        new { equipmentId = item.EquipmentId, user = item.User, client = item.Client, expiresAt = item.ExpiresAt };

    /// <summary>寫入前檢查：他人持有時回傳 409，否則回傳 null 並把寫入者登記為持有者。</summary>
    public static IResult? Guard(this EquipmentEditLockService locks, Guid equipmentId, ControllerBase controller)
    {
        EditLock? holder = locks.GuardWrite(equipmentId, controller.User.Identity!.Name!, controller.Request.ClientOf());
        return holder is null ? null : LockedBy(holder);
    }
}
