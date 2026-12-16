using System.IO.BACnet;
using System.Net;
using System.Net.Sockets;
using Scada.Server.Modules.Acquisition.Bacnet;

namespace Scada.Server.Tests.Acquisition;

public sealed class BacnetDriverTests
{
    [Fact]
    public void Ipv4ReadsWritesAndTimesOut()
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

        BacnetDriver driver = new();
        BacnetDevice device = new(Guid.NewGuid(), IPAddress.Loopback, port);
        BacnetPoint point = new(Guid.NewGuid(), (int)BacnetObjectTypes.OBJECT_ANALOG_VALUE, 1,
            (int)BacnetPropertyIds.PROP_PRESENT_VALUE);
        Assert.Equal(21.5, driver.Read(device, point, default));
        driver.Write(device, point, new BacnetValue(32.5f), 8, default);
        Assert.Equal(32.5, driver.Read(device, point, default));

        BacnetPoint silent = point with { ObjectInstance = 2 };
        Assert.Throws<TimeoutException>(() => driver.Read(device, silent, default));
        Assert.Throws<TimeoutException>(() => driver.Write(device, silent, new BacnetValue(0f), 8, default));
    }
}
