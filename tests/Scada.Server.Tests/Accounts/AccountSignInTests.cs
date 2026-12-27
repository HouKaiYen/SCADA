using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.SignIn;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Tests.Accounts;

public sealed class AccountSignInTests
{
    private const string Password = "old-password-123";

    [Fact]
    public async Task ChangingOwnPasswordKeepsOnlyTheCurrentSessionAndDropsTheInitialPasswordMark()
    {
        (AccountSignIn signIn, AccountSessions sessions) = Create("operator-one", Password);
        ClaimsPrincipal current = await LoginAsync(signIn, "operator-one", Password);
        ClaimsPrincipal other = await LoginAsync(signIn, "operator-one", Password);

        (AccountService.SaveResult result, ClaimsPrincipal? renewed) = await signIn.ChangePasswordAsync(
            current, signedIn: true, Password, "new-password-123", local: false, default);

        Assert.Equal(AccountService.SaveResult.Saved, result);
        Assert.True(sessions.IsActive(renewed));
        Assert.False(renewed!.HasClaim(AccountsModule.InitialPasswordSession, "true"));
        Assert.False(sessions.IsActive(other));
    }

    [Fact]
    public async Task ChangingTheInitialAdministratorPasswordEndsEverySession()
    {
        (AccountSignIn signIn, AccountSessions sessions) = Create(AccountService.DefaultAdmin, "admin");
        ClaimsPrincipal current = await LoginAsync(signIn, AccountService.DefaultAdmin, "admin");

        (AccountService.SaveResult result, ClaimsPrincipal? renewed) = await signIn.ChangePasswordAsync(
            current, signedIn: true, "admin", "new-password-123", local: true, default);

        Assert.Equal(AccountService.SaveResult.Saved, result);
        Assert.Null(renewed);
        Assert.False(sessions.IsActive(current));
    }

    [Fact]
    public async Task ResettingAPasswordEndsThatAccountsSessions()
    {
        (AccountSignIn signIn, AccountSessions sessions) = Create("operator-one", Password);
        ClaimsPrincipal current = await LoginAsync(signIn, "operator-one", Password);

        await signIn.ResetPasswordAsync("Operator-One", "engineer", "new-password-123", default);

        Assert.False(sessions.IsActive(current));
    }

    private static async Task<ClaimsPrincipal> LoginAsync(AccountSignIn signIn, string username, string password) =>
        (await signIn.LoginAsync(username, password, new ClaimsPrincipal(), null, null, default))!;

    private static (AccountSignIn, AccountSessions) Create(string username, string password)
    {
        AccountSessions sessions = new(TimeProvider.System, new SilentAudit());
        string hash = new PasswordHasher<string>().HashPassword(username, password);
        return (new AccountSignIn(new AccountService(new OneAccount(new StoredAccount(hash, "operator", true))), sessions),
            sessions);
    }

    private sealed class OneAccount(StoredAccount account) : IAccountStore
    {
        public Task<StoredAccount?> FindAsync(string username, CancellationToken cancellationToken) =>
            Task.FromResult<StoredAccount?>(account);
        public Task<bool> ChangePasswordAsync(string username, string newHash, string oldHash,
            CancellationToken cancellationToken) => Task.FromResult(true);
        public Task<bool> ResetPasswordAsync(string username, string newHash, CancellationToken cancellationToken) =>
            Task.FromResult(true);
        public Task<bool> RoleExistsAsync(string role, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<IReadOnlyList<AccountSummary>> ListAsync(CancellationToken cancellationToken) =>
            throw new NotSupportedException();
        public Task<bool> InsertAsync(string username, string hash, string role, CancellationToken cancellationToken) =>
            throw new NotSupportedException();
    }

    private sealed class SilentAudit : IAuditLog
    {
        public Task WriteAsync(AuditEvent entry, CancellationToken cancellationToken) => Task.CompletedTask;
    }
}
