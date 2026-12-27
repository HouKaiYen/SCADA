using Scada.Server.Modules.Cameras.Streaming;
using Microsoft.Extensions.Time.Testing;

namespace Scada.Server.Tests.Cameras;

public sealed class CameraPreviewsTests
{
    private readonly FakeTimeProvider clock = new();

    [Fact]
    public void ExpiredPreviewsStopAndFreeTheirPlace()
    {
        CameraPreviews previews = new(clock);
        Guid[] open = [.. Enumerable.Range(0, 4).Select(index => previews.Open($"rtsp://192.168.1.{index}/a")!.Value)];
        Assert.Null(previews.Open("rtsp://192.168.1.9/a"));

        Assert.True(previews.Close(open[0]));
        Assert.False(previews.IsOpen(open[0]));
        Assert.NotNull(previews.Open("rtsp://192.168.1.9/a"));

        clock.Advance(TimeSpan.FromMinutes(2));
        Assert.False(previews.IsOpen(open[1]));
        Assert.Empty(previews.Current());
        Assert.NotNull(previews.Open("rtsp://192.168.1.9/a"));
    }
}
