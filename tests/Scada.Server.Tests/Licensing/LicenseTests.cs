using Scada.Server.Modules.Licensing.Tracking;
using Scada.Server.Modules.Licensing.LicenseFiles;
using Scada.Server.Modules.Licensing.UsbDrives;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Scada.Server.Modules.Licensing;
using Xunit;

namespace Scada.Server.Tests.Licensing;

// 規格 access-and-licensing：離線 USB 授權、授權隨身碟移除、授權期限、授權金鑰隔離。
public sealed class LicenseTests : IDisposable
{
    private static readonly DateTimeOffset Start = new(2027, 6, 1, 8, 0, 0, TimeSpan.FromHours(8));
    private readonly RSA _issuer = RSA.Create(3072);

    public void Dispose() => _issuer.Dispose();

    private static LicenseVerifier Verifier(RSA key) => new(new ConfigurationBuilder()
        .AddInMemoryCollection(new Dictionary<string, string?> { ["Licensing:PublicKey"] = key.ExportSubjectPublicKeyInfoPem() })
        .Build());

    private static LicenseDocument Issue(RSA key, object content)
    {
        byte[] payload = JsonSerializer.SerializeToUtf8Bytes(content);
        return new(Convert.ToBase64String(payload),
            Convert.ToBase64String(key.SignData(payload, HashAlgorithmName.SHA256, RSASignaturePadding.Pss)));
    }

    private static object Content(string? expiresOn = null, int points = 100, int version = 2) =>
        new { version, driveId = new string('a', 64), pointLimit = points, issuedAt = Start, expiresOn };

#if DEBUG
    [Fact]
    public void PermanentAndExpiringLicensesAreRead()
    {
        LicenseVerifier verifier = Verifier(_issuer);
        LicenseGrant? permanent = verifier.Verify(Issue(_issuer, Content()));
        Assert.Equal((100, null), (permanent!.PointLimit, permanent.ExpiresOn));
        LicenseGrant? expiring = verifier.Verify(Issue(_issuer, Content("2027-06-30")));
        Assert.Equal(new DateOnly(2027, 6, 30), expiring!.ExpiresOn);
    }

    [Fact]
    public void AlteredForeignAndMalformedLicensesAreRefused()
    {
        LicenseVerifier verifier = Verifier(_issuer);
        LicenseDocument document = Issue(_issuer, Content());
        string more = Convert.ToBase64String(Encoding.UTF8.GetBytes(
            Encoding.UTF8.GetString(Convert.FromBase64String(document.Payload!)).Replace("100", "900", StringComparison.Ordinal)));
        Assert.Null(verifier.Verify(document with { Payload = more }));
        Assert.Null(verifier.Verify(document with { Signature = "不是簽章" }));
        Assert.Null(verifier.Verify(new(null, null)));
        using RSA other = RSA.Create(3072);
        Assert.Null(verifier.Verify(Issue(other, Content())));
        using RSA small = RSA.Create(2048);
        Assert.Null(Verifier(small).Verify(Issue(small, Content())));
        Assert.Null(verifier.Verify(Issue(_issuer, Content(points: 0))));
        Assert.Null(verifier.Verify(Issue(_issuer, Content(version: 1))));
    }
#else
    [Fact]
    public void ReleaseBuildIgnoresPublicKeysFromConfiguration() =>
        Assert.Null(Verifier(_issuer).Verify(Issue(_issuer, Content())));
#endif

    [Theory]
    [InlineData(null, false, 0, 5000, null)]
    [InlineData(100, false, 80, 100, null)]
    [InlineData(100, false, 80, 101, "需要 101 點，授權 100 點")]
    [InlineData(100, false, 150, 160, null)]
    [InlineData(100, true, 80, 81, "已於 2027/06/30 到期")]
    [InlineData(100, true, 80, 80, null)]
    public void QuotaRefusesOnlyIncreasesBeyondAValidLicense(int? limit, bool expired, int before, int after, string? reason)
    {
        LicenseGrant? grant = limit is { } points ? new(2, "a", points, Start, new DateOnly(2027, 6, 30)) : null;
        string? problem = PointQuota.Problem(LicenseState.None with { Grant = grant, Expired = expired }, before, after);
        if (reason is null)
        {
            Assert.Null(problem);
        }
        else
        {
            Assert.Contains(reason, problem, StringComparison.Ordinal);
        }
    }

    [Theory]
    [InlineData(@"USB\VID_0781&PID_5581\4C530001230101117392", true)]
    [InlineData(@"USB\VID_0781&PID_5581\6&2A1B3C4D&0&2", false)]
    [InlineData(@"USB\VID_0781&PID_5581\", false)]
    [InlineData(@"USB\VID_0781", false)]
    public void OnlyDrivesWithTheirOwnSerialCanBeLicensed(string instance, bool accepted) =>
        Assert.Equal(accepted, UsbDrive.FromInstance(instance, "隨身碟").Id is not null);

    [Fact]
    public void DriveIdentityDependsOnVendorProductAndSerial()
    {
        string? id = UsbDrive.FromInstance(@"USB\VID_0781&PID_5581\4C53A", "甲").Id;
        Assert.Equal(id, UsbDrive.FromInstance(@"usb\vid_0781&pid_5581\4c53a", "乙").Id);
        Assert.NotEqual(id, UsbDrive.FromInstance(@"USB\VID_0781&PID_5581\4C53B", "甲").Id);
        Assert.NotEqual(id, UsbDrive.FromInstance(@"USB\VID_0781&PID_5582\4C53A", "甲").Id);
    }

    [Fact]
    public void RemovedDriveKeepsWorkingFor72HoursAndResetsWhenPluggedBack()
    {
        LicenseTrack track = LicenseTrack.Seen(Start);
        track = track.Advance(false, Start.AddHours(10), TimeSpan.FromHours(10));
        Assert.Equal(TimeSpan.FromHours(62), track.GraceLeft);
        Assert.Equal(LicenseTrack.Grace, track.Advance(true, Start.AddHours(11), TimeSpan.FromHours(1)).GraceLeft);
        Assert.Equal(TimeSpan.Zero, track.Advance(false, Start.AddHours(73), TimeSpan.FromHours(63)).GraceLeft);
    }

    [Fact]
    public void RestartingOrChangingTheClockDoesNotRestartTheGracePeriod()
    {
        // 關機期間以時鐘計算
        LicenseTrack track = LicenseTrack.Seen(Start).Advance(false, Start.AddHours(40), TimeSpan.Zero);
        Assert.Equal(TimeSpan.FromHours(32), track.GraceLeft);
        // 調回時間後以累計的執行時間計算
        track = track.Advance(false, Start.AddHours(-100), TimeSpan.FromHours(20));
        Assert.Equal(TimeSpan.FromHours(12), track.GraceLeft);
    }

    [Fact]
    public void ExpiryUsesTheLatestDateEverReached()
    {
        LicenseGrant grant = new(2, "a", 100, Start, new DateOnly(2027, 6, 30));
        LicenseTrack track = LicenseTrack.Seen(new(2027, 6, 30, 23, 59, 0, TimeSpan.FromHours(8)));
        Assert.False(track.IsExpired(grant, TimeZoneInfo.CreateCustomTimeZone("t", TimeSpan.FromHours(8), "t", "t")));
        track = track.Advance(true, new(2027, 7, 1, 0, 1, 0, TimeSpan.FromHours(8)), TimeSpan.Zero)
            .Advance(true, Start, TimeSpan.Zero);
        Assert.True(track.IsExpired(grant, TimeZoneInfo.CreateCustomTimeZone("t", TimeSpan.FromHours(8), "t", "t")));
        Assert.False(track.IsExpired(grant with { ExpiresOn = null }, TimeZoneInfo.Utc));
    }
}
