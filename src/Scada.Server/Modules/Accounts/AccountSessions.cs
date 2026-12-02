using System.Security.Claims;
using Microsoft.Extensions.Caching.Memory;

namespace Scada.Server.Modules.Accounts;

internal sealed class AccountSessions : IDisposable
{
    internal const string ClaimType = "scada-session-id";
    internal static readonly TimeSpan Lifetime = TimeSpan.FromHours(8);
    private readonly MemoryCache active = new(new MemoryCacheOptions());

    public string Create()
    {
        string id = Guid.NewGuid().ToString("N");
        active.Set(id, true, Lifetime);
        return id;
    }

    public bool IsActive(ClaimsPrincipal? principal) =>
        principal?.FindFirstValue(ClaimType) is string id && active.TryGetValue(id, out _);

    public void Revoke(ClaimsPrincipal principal)
    {
        if (principal.FindFirstValue(ClaimType) is string id)
        {
            active.Remove(id);
        }
    }

    public void Dispose() => active.Dispose();
}
