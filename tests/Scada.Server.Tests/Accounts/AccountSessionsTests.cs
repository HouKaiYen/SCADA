using System.Security.Claims;
using Microsoft.Extensions.Time.Testing;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Tests.Accounts;

public sealed class AccountSessionsTests
{
    private sealed class RecordingAudit : IAuditLog
    {
        public List<AuditEvent> Entries { get; } = [];
        public Task WriteAsync(AuditEvent entry, CancellationToken cancellationToken)
        {
            Entries.Add(entry);
            return Task.CompletedTask;
        }
    }

    private static ClaimsPrincipal Principal(string id) =>
        new(new ClaimsIdentity([new Claim(AccountSessions.ClaimType, id)], "test"));

    [Fact]
    public async Task SessionExpiresAfterEightHoursAndIsRecordedAtExpiryTime()
    {
        FakeTimeProvider clock = new(new DateTimeOffset(2026, 12, 23, 8, 0, 0, TimeSpan.Zero));
        RecordingAudit audit = new();
        AccountSessions sessions = new(clock, audit);
        string id = sessions.Create("operator", "192.168.1.20", "Chrome");

        clock.Advance(TimeSpan.FromHours(7) + TimeSpan.FromMinutes(59));
        await sessions.SweepAsync(CancellationToken.None);
        Assert.True(sessions.IsActive(Principal(id)));
        Assert.Empty(audit.Entries);

        clock.Advance(TimeSpan.FromMinutes(1) + TimeSpan.FromSeconds(30));
        await sessions.SweepAsync(CancellationToken.None);
        Assert.False(sessions.IsActive(Principal(id)));
        AuditEvent expired = Assert.Single(audit.Entries);
        Assert.Equal("session.expire", expired.Operation);
        Assert.Equal("operator", expired.Actor);
        Assert.Equal(new DateTimeOffset(2026, 12, 23, 16, 0, 0, TimeSpan.Zero), expired.OccurredAt);
        Assert.Equal("192.168.1.20", expired.SourceIp);
        Assert.Equal("Chrome", expired.UserAgent);

        await sessions.SweepAsync(CancellationToken.None);
        Assert.Single(audit.Entries);
    }

    [Fact]
    public async Task RevokeWritesReasonOnceAndLogoutDoesNotWriteExpiry()
    {
        FakeTimeProvider clock = new(DateTimeOffset.Parse("2026-12-23T08:00:00Z", null));
        RecordingAudit audit = new();
        AccountSessions sessions = new(clock, audit);
        string revoked = sessions.Create("admin", "10.0.0.1", "Edge");
        string loggedOut = sessions.Create("admin", "10.0.0.1", "Edge");

        await sessions.EndAsync(Principal(revoked), "initial-password-changed", CancellationToken.None);
        await sessions.EndAsync(Principal(revoked), "initial-password-changed", CancellationToken.None);
        await sessions.EndAsync(Principal(loggedOut), null, CancellationToken.None);
        clock.Advance(TimeSpan.FromHours(9));
        await sessions.SweepAsync(CancellationToken.None);

        AuditEvent entry = Assert.Single(audit.Entries);
        Assert.Equal("session.revoke", entry.Operation);
        Assert.Equal("initial-password-changed", entry.Target);
        Assert.False(sessions.IsActive(Principal(loggedOut)));
    }
    private static (FakeTimeProvider Clock, RecordingAudit Audit, AccountSessions Sessions) Start()
    {
        FakeTimeProvider clock = new(new DateTimeOffset(2026, 12, 23, 8, 0, 0, TimeSpan.Zero));
        RecordingAudit audit = new();
        return (clock, audit, new AccountSessions(clock, audit));
    }

    [Fact]
    public async Task OpenScreenBecomesViewOnlyAfterEightHoursAndRecordsExpiryOnce()
    {
        (FakeTimeProvider clock, RecordingAudit audit, AccountSessions sessions) = Start();
        ClaimsPrincipal screen = Principal(sessions.Create("operator", null, null));
        Assert.True(sessions.Connect(screen, "c1", () => { }));

        clock.Advance(TimeSpan.FromHours(8));
        Assert.Equal(SessionState.ViewOnly, sessions.StateOf(screen));
        Assert.False(sessions.IsActive(screen));
        clock.Advance(TimeSpan.FromDays(3));
        await sessions.SweepAsync(CancellationToken.None);
        await sessions.SweepAsync(CancellationToken.None);

        Assert.Equal(SessionState.ViewOnly, sessions.StateOf(screen));
        Assert.Equal("session.expire", Assert.Single(audit.Entries).Operation);
    }

    [Fact]
    public async Task ViewingEndsOnlyAfterTheLastConnectionIsGoneForMoreThanTenMinutes()
    {
        (FakeTimeProvider clock, RecordingAudit audit, AccountSessions sessions) = Start();
        ClaimsPrincipal screen = Principal(sessions.Create("operator", null, null));
        sessions.Connect(screen, "c1", () => { });
        sessions.Connect(screen, "c2", () => { });
        clock.Advance(TimeSpan.FromHours(9));

        sessions.Disconnect(screen, "c1");
        clock.Advance(TimeSpan.FromHours(1));
        Assert.Equal(SessionState.ViewOnly, sessions.StateOf(screen));

        sessions.Disconnect(screen, "c2");
        clock.Advance(TimeSpan.FromMinutes(10));
        Assert.True(sessions.Connect(screen, "c3", () => { }));
        sessions.Disconnect(screen, "c3");
        clock.Advance(TimeSpan.FromMinutes(10) + TimeSpan.FromSeconds(1));

        Assert.Equal(SessionState.Ended, sessions.StateOf(screen));
        Assert.False(sessions.Connect(screen, "c4", () => { }));
        await sessions.SweepAsync(CancellationToken.None);
        Assert.Single(audit.Entries);
    }

    [Fact]
    public void SessionWithoutAnOpenScreenEndsAtExpiry()
    {
        (FakeTimeProvider clock, _, AccountSessions sessions) = Start();
        ClaimsPrincipal never = Principal(sessions.Create("operator", null, null));
        ClaimsPrincipal closedEarly = Principal(sessions.Create("operator", null, null));
        ClaimsPrincipal closedJustBefore = Principal(sessions.Create("operator", null, null));
        sessions.Connect(closedEarly, "c1", () => { });
        sessions.Connect(closedJustBefore, "c2", () => { });
        sessions.Disconnect(closedEarly, "c1");
        clock.Advance(TimeSpan.FromHours(8) - TimeSpan.FromMinutes(5));
        sessions.Disconnect(closedJustBefore, "c2");
        clock.Advance(TimeSpan.FromMinutes(5));

        Assert.Equal(SessionState.Ended, sessions.StateOf(never));
        Assert.Equal(SessionState.Ended, sessions.StateOf(closedEarly));
        Assert.Equal(SessionState.ViewOnly, sessions.StateOf(closedJustBefore));
    }

    [Fact]
    public async Task LogoutAndAccountChangesEndViewingImmediatelyAndCloseItsConnections()
    {
        (FakeTimeProvider clock, RecordingAudit audit, AccountSessions sessions) = Start();
        ClaimsPrincipal loggedOut = Principal(sessions.Create("operator", null, null));
        ClaimsPrincipal reset = Principal(sessions.Create("admin", null, null));
        List<string> closed = [];
        sessions.Connect(loggedOut, "c1", () => closed.Add("c1"));
        sessions.Connect(reset, "c2", () => closed.Add("c2"));
        clock.Advance(TimeSpan.FromHours(9));
        Assert.Equal(["admin", "operator"], sessions.ViewOnlyAccounts().Order());

        await sessions.EndAsync(loggedOut, null, CancellationToken.None);
        await sessions.RevokeAccountAsync("admin", "account-removed", CancellationToken.None);

        Assert.Equal(SessionState.Ended, sessions.StateOf(loggedOut));
        Assert.Equal(SessionState.Ended, sessions.StateOf(reset));
        Assert.Equal(["c1", "c2"], closed);
        // 掃描前就結束的到期工作階段仍要留下逾時紀錄
        Assert.Equal(["session.expire", "session.expire", "session.revoke"], audit.Entries.Select(item => item.Operation).Order());
    }

    [Theory]
    [InlineData(null, 28800)]
    [InlineData("10", 10)]
    [InlineData("0", 28800)]
    [InlineData("999999", 28800)]
    [InlineData("abc", 28800)]
    public void ConfiguredLifetimeCanOnlyShorten(string? configured, int seconds)
    {
        Assert.Equal(TimeSpan.FromSeconds(seconds), AccountSessions.LifetimeFrom(configured));
    }
}
