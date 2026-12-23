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

        await sessions.RevokeAsync(Principal(revoked), "initial-password-changed", CancellationToken.None);
        await sessions.RevokeAsync(Principal(revoked), "initial-password-changed", CancellationToken.None);
        sessions.Revoke(Principal(loggedOut));
        clock.Advance(TimeSpan.FromHours(9));
        await sessions.SweepAsync(CancellationToken.None);

        AuditEvent entry = Assert.Single(audit.Entries);
        Assert.Equal("session.revoke", entry.Operation);
        Assert.Equal("initial-password-changed", entry.Target);
        Assert.False(sessions.IsActive(Principal(loggedOut)));
    }
}
