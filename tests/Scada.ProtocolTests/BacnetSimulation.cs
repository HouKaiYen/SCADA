using System.IO.BACnet;
using System.Net;
using System.Net.Sockets;
using Scada.Server.Modules.Acquisition.Bacnet;

internal static class BacnetSimulation
{
    public static void Verify()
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
        Expect(driver.Read(device, point, default) == 21.5);
        driver.Write(device, point, new BacnetValue(32.5f), 8, default);
        Expect(driver.Read(device, point, default) == 32.5);

        BacnetPoint silent = point with { ObjectInstance = 2 };
        ExpectTimeout(() => driver.Read(device, silent, default));
        ExpectTimeout(() => driver.Write(device, silent, new BacnetValue(0f), 8, default));
        Console.WriteLine("PASS: point-management / BACnet IPv4 read, write and timeout");
    }

    private static void ExpectTimeout(Action operation)
    {
        try
        {
            operation();
        }
        catch (TimeoutException)
        {
            return;
        }
        throw new InvalidOperationException("Expected a BACnet request timeout.");
    }

    private static void Expect(bool condition)
    {
        if (!condition)
        {
            throw new InvalidOperationException("BACnet property did not match the simulator.");
        }
    }
}
