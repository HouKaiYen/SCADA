using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.EditLocks;

/// <summary>編輯登記的 HTTP 回應與請求來源：分頁代號取自標頭，被他人持有時回 409 lockedByOther。</summary>
internal static class EditLockResponse
{
    public const string ClientHeader = "X-Client-Id";

    public static string ClientOf(this HttpRequest request) =>
        request.Headers[ClientHeader].FirstOrDefault()?.Trim() ?? "";

    public static IResult Held(EditLock holder) => Results.Ok(Describe(holder));

    public static IResult LockedBy(EditLock holder) => OperationResponse.Conflict(new ConflictInfo(
        "lockedByOther", $"「{holder.User}」正在編輯{NameOf(holder.Key.Kind)}，請等對方完成。", Describe(holder)));

    /// <summary>
    /// 取得或續期；<paramref name="takeover"/> 為強制接手，只有工程人員可用。
    /// 只有接手（含被拒絕的嘗試）以 <paramref name="takeoverOperation"/> 留稽核，一般取得與續期不留。
    /// </summary>
    public static IResult ClaimOrTakeOver(this EditLockService locks, EditLockKey key, ControllerBase controller,
        bool takeover, string takeoverOperation)
    {
        string user = controller.User.Identity!.Name!;
        if (!takeover)
        {
            EditLockResult result = locks.Claim(key, user, controller.Request.ClientOf());
            return result.Held ? Held(result.Holder) : LockedBy(result.Holder);
        }

        controller.HttpContext.Items[AuditedOperationAttribute.RuntimeOperationKey] = takeoverOperation;
        if (!controller.User.IsInRole(AccountRoles.Engineer))
        {
            return Results.Forbid();
        }

        return Held(locks.TakeOver(key, user, controller.Request.ClientOf()).Holder);
    }

    public static object Describe(EditLock item)
    {
        if (item.Key.Kind == EditLockKind.Equipment)
        {
            return new { equipmentId = item.Key.Id, user = item.User, client = item.Client, expiresAt = item.ExpiresAt };
        }

        string[] page = item.Key.Id.Split('/');
        return new { subsystemId = page[0], pageId = page[1], user = item.User, client = item.Client, expiresAt = item.ExpiresAt };
    }

    /// <summary>寫入前檢查：他人持有時回傳 409，否則回傳 null 並把寫入者登記為持有者。</summary>
    public static IResult? Guard(this EditLockService locks, EditLockKey key, ControllerBase controller)
    {
        EditLock? holder = locks.GuardWrite(key, controller.User.Identity!.Name!, controller.Request.ClientOf());
        return holder is null ? null : LockedBy(holder);
    }

    private static string NameOf(EditLockKind kind) => kind == EditLockKind.Equipment ? "此設備" : "此圖控頁面";
}
