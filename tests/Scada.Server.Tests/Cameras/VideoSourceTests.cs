using Scada.Server.Modules.Cameras.Streaming;
using Microsoft.AspNetCore.DataProtection;
using Scada.Server.Modules.Cameras;

namespace Scada.Server.Tests.Cameras;

public sealed class VideoSourceTests
{
    private readonly CameraSecrets secrets = new(new EphemeralDataProtectionProvider());
    private readonly VideoSource source = new();

    [Fact]
    public void KeepsThePasswordUnlessANewOneIsGiven()
    {
        source.Apply(new VideoSourceInput("rtsp://192.168.1.10/a", "admin", "secret"), secrets);
        string? saved = source.ProtectedPassword;
        Assert.DoesNotContain("secret", saved, StringComparison.Ordinal);
        Assert.Equal("secret", secrets.Reveal(saved));

        source.Apply(new VideoSourceInput("rtsp://192.168.1.10/b", "admin", null), secrets);
        Assert.Equal(("rtsp://192.168.1.10/b", saved), (source.Url, source.ProtectedPassword));

        source.Apply(new VideoSourceInput("rtsp://192.168.1.10/b", "admin", ""), secrets);
        Assert.Null(source.ProtectedPassword);
    }

    [Fact]
    public void RemovingTheAddressRemovesTheCredentials()
    {
        source.Apply(new VideoSourceInput("rtsp://admin:secret@192.168.1.10/a", null, null), secrets);
        Assert.Equal(("admin", true), (source.Username, source.ProtectedPassword is not null));

        source.Apply(new VideoSourceInput(" ", "admin", null), secrets);
        Assert.Equal((null, null, null), (source.Url, source.Username, source.ProtectedPassword));
    }

    [Fact]
    public void UnreadablePasswordIsTreatedAsMissing()
    {
        Assert.Null(secrets.Reveal(null));
        Assert.Null(new CameraSecrets(new EphemeralDataProtectionProvider()).Reveal(secrets.Protect("secret")));
    }
}
