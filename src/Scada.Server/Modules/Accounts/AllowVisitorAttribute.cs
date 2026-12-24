namespace Scada.Server.Modules.Accounts;

/// <summary>
/// 標示未登入的訪客（免登入查看）也能使用的讀取端點與即時介面方法。訪客只能使用有標示的項目；漏標時一律拒絕。
/// 標示的項目必須以 <c>RoleAccess</c> 依開放的子系統過濾內容。新增標示須同時更新 AllowVisitorTests 的清單。
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
internal sealed class AllowVisitorAttribute : Attribute;
