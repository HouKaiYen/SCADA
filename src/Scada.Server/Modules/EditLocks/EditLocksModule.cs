namespace Scada.Server.Modules.EditLocks;

internal static class EditLocksModule
{
    public static void AddEditLocks(this IServiceCollection services) => services.AddSingleton<EditLockService>();
}
