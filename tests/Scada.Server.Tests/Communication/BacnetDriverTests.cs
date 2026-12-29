using Scada.Server.Modules.Communication.Bacnet;
using System.IO.BACnet;
using System.Net;
using System.Net.Sockets;

namespace Scada.Server.Tests.Communication;

public sealed class BacnetDriverTests
{
    [Fact]
    public async Task Ipv4ReadsWritesAndTimesOut()
    {
        int port;
        using (UdpClient reservation = new(new IPEndPoint(IPAddress.Loopback, 0)))
        {
            port = ((IPEndPoint)reservation.Client.LocalEndPoint!).Port;
        }

        using BacnetClient simulator = new(new BacnetIpUdpProtocolTransport(port, true, localEndpointIp: "127.0.0.1"));
        float presentValue = 21.5f;
        simulator.OnReadPropertyRequest += (sender, remote, invoke, item, property, _) =>
        {
            if (item.instance == 1)
            {
                sender.ReadPropertyResponse(remote, invoke, null, item, property, [new BacnetValue(presentValue)]);
            }
        };
        simulator.OnWritePropertyRequest += (sender, remote, invoke, item, value, _) =>
        {
            if (item.instance == 1)
            {
                presentValue = (float)value.value[0].Value;
                sender.SimpleAckResponse(remote, BacnetConfirmedServices.SERVICE_CONFIRMED_WRITE_PROPERTY, invoke);
            }
        };
        simulator.Start();

        BacnetDriver driver = new(TimeProvider.System);
        BacnetDevice device = new(Guid.NewGuid(), IPAddress.Loopback, port);
        BacnetPoint point = new(Guid.NewGuid(), (int)BacnetObjectTypes.OBJECT_ANALOG_VALUE, 1,
            (int)BacnetPropertyIds.PROP_PRESENT_VALUE);
        Assert.Equal(21.5, (await driver.TryReadAsync(device, [point], default))[0].Value);
        driver.Write(device, point, new BacnetValue(32.5f), 8, default);
        Assert.Equal(32.5, (await driver.TryReadAsync(device, [point], default))[0].Value);

        BacnetPoint silent = point with { ObjectInstance = 2 };
        Assert.IsType<TimeoutException>((await driver.TryReadAsync(device, [silent], default))[0].Error);
        Assert.Throws<TimeoutException>(() => driver.Write(device, silent, new BacnetValue(0f), 8, default));
    }
}
