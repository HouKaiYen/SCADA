using Scada.Server.Modules.Cameras.Streaming;

namespace Scada.Server.Tests.Cameras;

public sealed class VideoAddressTests
{
    [Theory]
    [InlineData("rtsp://192.168.30.11:554/stream1")]
    [InlineData("rtsp://192.168.30.11/cam/realmonitor?channel=1&subtype=0")]
    [InlineData("rtsps://nvr.local:322/ch1")]
    [InlineData("rtmp://192.168.30.12/live/cam")]
    [InlineData("srt://192.168.30.13:8890?streamid=read:cam")]
    [InlineData("http://192.168.30.14/live/index.m3u8")]
    [InlineData("https://nvr.local/live/index.m3u8?token=a")]
    [InlineData("rtsp://[fd00::12]:554/a")]
    public void AcceptsSupportedAddresses(string url)
    {
        Assert.Null(VideoAddress.Problem(url));
    }

    [Theory]
    [InlineData("192.168.30.11/stream1", "連結須以")]
    [InlineData("ftp://192.168.30.11/a", "連結須以")]
    [InlineData("rtsp://", "請填寫")]
    [InlineData("rtsp://192.168.30.999/stream1", "IP")]
    [InlineData("rtsp://192.168.30/stream1", "IP")]
    [InlineData("rtsp://192.168.30.11:99999/stream1", "連接埠")]
    [InlineData("rtsp://192.168.30.11:0/stream1", "連接埠")]
    [InlineData("http://192.168.30.14/", ".m3u8")]
    [InlineData("rtsp://192.168.30.11/a b", "空白")]
    [InlineData("rtsp://127.0.0.1/a", "本機")]
    [InlineData("rtsp://LOCALHOST:554/a", "本機")]
    [InlineData("rtsp://localhost./a", "本機")]
    [InlineData("rtsp://0.0.0.0/a", "本機")]
    [InlineData("rtsp://169.254.10.1/a", "本機")]
    [InlineData("rtsp://[::1]/a", "本機")]
    [InlineData("rtsp://[::ffff:127.0.0.1]/a", "本機")]
    [InlineData("rtsp://[fe80::1]/a", "本機")]
    public void RejectsWrongOrLocalAddresses(string url, string reason)
    {
        Assert.Contains(reason, VideoAddress.Problem(url), StringComparison.Ordinal);
    }

    [Fact]
    public void SplitsCredentialsOutOfTheAddress()
    {
        Assert.Equal(new VideoAddress("rtsp://192.168.30.11:554/s1", "admin", "p@ss#"),
            VideoAddress.Split(" rtsp://admin:p@ss%23@192.168.30.11:554/s1 "));
        Assert.Equal(new VideoAddress("rtsp://192.168.30.11/s1", "admin", null),
            VideoAddress.Split("rtsp://admin@192.168.30.11/s1"));
        Assert.Equal(new VideoAddress("rtsp://192.168.30.11/a@b", null, null),
            VideoAddress.Split("rtsp://192.168.30.11/a@b"));
    }

    [Fact]
    public void LocalAddressesNeedTheHostSetting()
    {
        Assert.Null(VideoAddress.Problem("rtsp://127.0.0.1:8554/a", allowLocal: true));
        Assert.Contains("IP", VideoAddress.Problem("rtsp://127.0.1/a", allowLocal: true), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("rtsp://admin:p%40ss@192.168.30.11/s1", "192.168.30.11", 554)]
    [InlineData("rtsps://nvr.local/s1", "nvr.local", 322)]
    [InlineData("rtmp://192.168.30.12:1936/live", "192.168.30.12", 1936)]
    [InlineData("https://nvr.local/a.m3u8", "nvr.local", 443)]
    public void KnowsWhereToConnect(string url, string host, int port)
    {
        Assert.Equal((host, port), VideoAddress.TcpTarget(url));
        Assert.Null(VideoAddress.TcpTarget("srt://192.168.30.13:8890"));
    }

    [Fact]
    public void CredentialsAreEscapedForTheRelay()
    {
        Assert.Equal("rtsp://admin:p%40ss%23@192.168.30.11/s1",
            VideoAddress.WithCredentials("rtsp://192.168.30.11/s1", "admin", "p@ss#"));
        Assert.Equal("rtsp://admin@192.168.30.11/s1", VideoAddress.WithCredentials("rtsp://192.168.30.11/s1", "admin", null));
        Assert.Equal("srt://192.168.30.13:8890", VideoAddress.WithCredentials("srt://192.168.30.13:8890", "admin", "x"));
    }
}
