using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Communication;
using System.Diagnostics;
using System.IO.BACnet;
using System.Net;
using System.Net.Sockets;
using Microsoft.Extensions.Time.Testing;

namespace Scada.Server.Tests.Communication;

/// <summary>以本機模擬設備驗證一次讀取多個物件；模擬設備的物件值等於物件編號。</summary>
public sealed class BacnetBatchTests
{
    [Fact]
    public async Task ObjectsAreReadTogetherAndOneMissingObjectOnlyFailsItself()
    {
        using FakeDevice device = new(largestBatch: 20) { Missing = [7] };
        BacnetPoint[] points = Points(45);

        IReadOnlyList<BacnetRead> reads = await new BacnetDriver(TimeProvider.System).TryReadAsync(device.Settings, points, default);

        Assert.Equal([20, 20, 5], device.Batches);
        Assert.Equal(0, device.SingleReads);
        Assert.Equal(CommunicationFailure.DeviceError, reads[6].Failure?.Kind);
        Assert.Equal(points.Where(point => point.ObjectInstance != 7).Select(point => (double?)point.ObjectInstance),
            reads.Where((_, index) => index != 6).Select(read => read.Value));
    }

    [Theory]
    [InlineData(5, new[] { 20, 5, 5, 5, 5, 5 }, 0)]
    [InlineData(1, new[] { 20, 5 }, 25)]
    public async Task SmallerBatchesAreUsedWhenTheDeviceRefuses(int largest, int[] batches, int singles)
    {
        using FakeDevice device = new(largest);
        FakeTimeProvider clock = new();
        BacnetDriver driver = new(clock);
        BacnetPoint[] points = Points(25);

        Assert.All(await driver.TryReadAsync(device.Settings, points, default), read => Assert.Null(read.Failure));
        Assert.Equal(batches, device.Batches);
        Assert.Equal(singles, device.SingleReads);

        // 記住可用的數量，不再每輪重試；一段時間後才再試
        device.Batches.Clear();
        await driver.TryReadAsync(device.Settings, points, default);
        Assert.DoesNotContain(20, device.Batches);
        clock.Advance(TimeSpan.FromMinutes(11));
        await driver.TryReadAsync(device.Settings, points, default);
        Assert.Contains(20, device.Batches);
    }

    [Fact]
    public async Task DeviceThatIgnoresBatchesIsReadOneByOne()
    {
        using FakeDevice device = new(largestBatch: 0);
        BacnetDriver driver = new(TimeProvider.System);

        Assert.All(await driver.TryReadAsync(device.Settings, Points(10), default), read => Assert.Null(read.Failure));
    }

    [Fact]
    public async Task OfflineDeviceFinishesInSecondsAndRecoversAtOnce()
    {
        using FakeDevice device = new(largestBatch: 20) { Offline = true };
        BacnetDriver driver = new(TimeProvider.System);
        BacnetPoint[] points = Points(100);
        Stopwatch elapsed = Stopwatch.StartNew();

        Assert.All(await driver.TryReadAsync(device.Settings, points, default),
            read => Assert.Equal(CommunicationFailure.Timeout, read.Failure?.Kind));
        Assert.True(elapsed.Elapsed < TimeSpan.FromSeconds(12), $"離線判斷花了 {elapsed.Elapsed}");

        device.Offline = false;
        device.Batches.Clear();
        Assert.All(await driver.TryReadAsync(device.Settings, points, default), read => Assert.Null(read.Failure));
        Assert.Equal([20, 20, 20, 20, 20], device.Batches);
    }

    [Fact]
    public async Task SilentObjectsAtTheFrontDoNotHideTheOthers()
    {
        using FakeDevice device = new(largestBatch: 0) { Silent = [1, 2] };
        BacnetDriver driver = new(TimeProvider.System);
        BacnetPoint[] points = Points(5);

        await driver.TryReadAsync(device.Settings, points, default);
        IReadOnlyList<BacnetRead> reads = await driver.TryReadAsync(device.Settings, points, default);

        Assert.Equal([null, null, 3, 4, 5], reads.Select(read => read.Value));
    }

    [Fact]
    public async Task SampledDeviceKeepsOneConnectionUntilItIsNoLongerSampled()
    {
        using FakeDevice device = new(largestBatch: 20);
        using BacnetDriver driver = new(TimeProvider.System);
        driver.Keep([device.Settings]);

        for (int round = 0; round < 3; round++)
        {
            await driver.TryReadAsync(device.Settings, Points(25), default);
        }

        Assert.Single(device.Callers);

        driver.Keep([]);
        await driver.TryReadAsync(device.Settings, Points(25), default);
        await driver.TryReadAsync(device.Settings, Points(25), default);
        Assert.Equal(3, device.Callers.Count);
    }

    private static BacnetPoint[] Points(int count) => [.. Enumerable.Range(1, count).Select(instance => new BacnetPoint(
        Guid.NewGuid(), (int)BacnetObjectTypes.OBJECT_ANALOG_VALUE, instance, (int)BacnetPropertyIds.PROP_PRESENT_VALUE))];

    /// <summary>largestBatch：一次最多接受幾個物件，超過就拒絕；0 代表不回應合併讀取。</summary>
    private sealed class FakeDevice : IDisposable
    {
        private readonly BacnetClient server;

        public FakeDevice(int largestBatch)
        {
            int port;
            using (UdpClient reservation = new(new IPEndPoint(IPAddress.Loopback, 0)))
            {
                port = ((IPEndPoint)reservation.Client.LocalEndPoint!).Port;
            }

            Settings = new BacnetDevice(Guid.NewGuid(), IPAddress.Loopback, port);
            server = new BacnetClient(new BacnetIpUdpProtocolTransport(port, true, localEndpointIp: "127.0.0.1"));
            server.OnReadPropertyRequest += (sender, remote, invoke, item, property, _) =>
            {
                if (Offline || Silent.Contains((int)item.instance))
                {
                    return;
                }

                SingleReads++;
                sender.ReadPropertyResponse(remote, invoke, null, item, property, [new BacnetValue((float)item.instance)]);
            };
            server.OnReadPropertyMultipleRequest += (sender, remote, invoke, items, _) =>
            {
                if (Offline || largestBatch == 0)
                {
                    return;
                }

                Batches.Add(items.Count);
                Callers.Add(remote.ToString());
                if (items.Count > largestBatch || largestBatch == 1)
                {
                    sender.ErrorResponse(remote, BacnetConfirmedServices.SERVICE_CONFIRMED_READ_PROP_MULTIPLE, invoke,
                        BacnetErrorClasses.ERROR_CLASS_SERVICES, BacnetErrorCodes.ERROR_CODE_SERVICE_REQUEST_DENIED);
                    return;
                }

                sender.ReadPropertyMultipleResponse(remote, invoke, null, [.. items.Select(item => new BacnetReadAccessResult(
                    item.objectIdentifier, [new BacnetPropertyValue
                    {
                        property = item.propertyReferences[0],
                        value = [Missing.Contains((int)item.objectIdentifier.instance)
                            ? new BacnetValue(BacnetApplicationTags.BACNET_APPLICATION_TAG_ERROR,
                                new BacnetError(BacnetErrorClasses.ERROR_CLASS_OBJECT, BacnetErrorCodes.ERROR_CODE_UNKNOWN_OBJECT))
                            : new BacnetValue((float)item.objectIdentifier.instance)]
                    }]))]);
            };
            server.Start();
        }

        public BacnetDevice Settings { get; }
        public HashSet<int> Missing { get; init; } = [];
        public HashSet<int> Silent { get; init; } = [];
        public volatile bool Offline;
        public List<int> Batches { get; } = [];

        /// <summary>用過的來源位址與連接埠；每條連線各不相同。</summary>
        public HashSet<string> Callers { get; } = [];
        public int SingleReads { get; private set; }

        public void Dispose() => server.Dispose();
    }
}
