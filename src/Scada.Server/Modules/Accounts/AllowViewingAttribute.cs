namespace Scada.Server.Modules.Accounts;

/// <summary>
/// 標示只供查看、沒有副作用的端點與即時介面方法。沒有有效登入的身分（僅供查看的工作階段，之後的免登入訪客）
/// 只能使用有標示的項目；漏標時是看不到，而不是外洩。新增標示須同時更新 AllowViewingTests 的清單。
/// </summary>
[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class)]
internal sealed class AllowViewingAttribute : Attribute;
