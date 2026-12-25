using System.Diagnostics.CodeAnalysis;
using System.IO.BACnet;
using System.Net;
using System.Net.Sockets;
using Scada.Server.Modules.Acquisition.Modbus;

namespace Scada.Server.Modules.Acquisition.Bacnet;

/// <summary>一次物件讀取的結果；失敗時沒有值，帶原因與原始錯誤。</summary>
internal readonly record struct BacnetRead(double? Value, ModbusFailure? Failure, Exception? Error);

[SuppressMessage("Performance", "CA1822", Justification = "以 DI 注入的通訊驅動，保留執行個體方法以便替換與測試")]
internal sealed class BacnetDriver
{
    public double Read(BacnetDevice device, BacnetPoint point, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        using BacnetClient client = OpenClient(device);
        if (!client.ReadPropertyRequest(Address(device), Object(point), (BacnetPropertyIds)point.PropertyId,
            out IList<BacnetValue> values))
        {
            throw new TimeoutException("BACnet/IP did not respond to ReadProperty.");
        }

        double? number = values.Count == 1 ? values[0].Value switch
        {
            bool item => item ? 1 : 0,
            int item => item,
            uint item => item,
            float item => item,
            double item => item,
            _ => null
        } : null;
        return number is double value && double.IsFinite(value)
            ? value
            : throw new InvalidDataException("The BACnet/IP property did not contain a finite scalar.");
    }

    /// <summary>讀取物件；設備沒回應、連不上或回應錯誤時回傳原因，不拋出例外。</summary>
    public BacnetRead TryRead(BacnetDevice device, BacnetPoint point, CancellationToken cancellationToken)
    {
        try
        {
            return new BacnetRead(Read(device, point, cancellationToken), null, null);
        }
        // 套件以 Exception 本身回報設備的錯誤回應
        catch (Exception error) when (error is IOException or SocketException or TimeoutException or InvalidDataException
            || error.GetType() == typeof(Exception))
        {
            string kind = error switch
            {
                TimeoutException => ModbusFailure.Timeout,
                IOException or SocketException => ModbusFailure.ConnectionFailed,
                _ => ModbusFailure.DeviceError
            };
            return new BacnetRead(null, new ModbusFailure(kind, null), error);
        }
    }

    public void Write(BacnetDevice device, BacnetPoint point, BacnetValue value, byte? priority,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        using BacnetClient client = OpenClient(device);
        // 套件的 WritePropertyRequest 逾時會重送；控制命令只送一次
        using BacnetAsyncResult result = (BacnetAsyncResult)client.BeginWritePropertyRequest(Address(device), Object(point),
            (BacnetPropertyIds)point.PropertyId, [value], waitForTransmit: true, priority: priority);
        if (!result.WaitForDone(client.Timeout))
        {
            throw new TimeoutException("BACnet/IP did not acknowledge WriteProperty.");
        }

        client.EndWritePropertyRequest(result, out Exception? error);
        if (error is not null)
        {
            throw error;
        }
    }

    private static BacnetAddress Address(BacnetDevice device) =>
        new(BacnetAddressTypes.IP, new IPEndPoint(device.Address, device.Port).ToString());

    private static BacnetObjectId Object(BacnetPoint point) =>
        new((BacnetObjectTypes)point.ObjectType, (uint)point.ObjectInstance);

    private static BacnetClient OpenClient(BacnetDevice device)
    {
        using UdpClient route = new(AddressFamily.InterNetwork);
        route.Connect(device.Address, device.Port);
        string localAddress = ((IPEndPoint)route.Client.LocalEndPoint!).Address.ToString();
        BacnetClient client = new(new BacnetIpUdpProtocolTransport(0, true, localEndpointIp: localAddress),
            timeout: 1000, retries: 1);
        try
        {
            client.Start();
            return client;
        }
        catch
        {
            client.Dispose();
            throw;
        }
    }
}
