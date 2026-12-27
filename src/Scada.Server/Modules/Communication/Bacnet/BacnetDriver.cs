using Scada.Server.Modules.DataImport.PointTable;
using System.Collections.Concurrent;
using System.Diagnostics.CodeAnalysis;
using System.IO.BACnet;
using System.Net;
using System.Net.Sockets;

namespace Scada.Server.Modules.Communication.Bacnet;

/// <summary>一次物件讀取的結果；失敗時沒有值，帶原因與原始錯誤。</summary>
internal readonly record struct BacnetRead(double? Value, CommunicationFailure? Failure, Exception? Error);

internal sealed class BacnetDriver(TimeProvider clock) : IDisposable
{
    /// <summary>連續幾次沒有回應就視為設備沒有回應，其餘物件不再逐一等待逾時。</summary>
    private const int MaxSilent = 2;

    /// <summary>回應約 300 位元組，低於小型設備常見的 480 位元組上限。</summary>
    private const int LargestBatch = 20;
    private const int SmallerBatch = 5;

    /// <summary>BACnet 以最大值代表不指定陣列索引。</summary>
    private const uint WholeProperty = uint.MaxValue;

    /// <summary>設備不接受較大的數量後，隔多久再試一次。</summary>
    private static readonly TimeSpan RetryLargest = TimeSpan.FromMinutes(10);

    /// <summary>設備一次可讀取的物件數與得知的時間，以及逐一讀取時先試第幾個物件。</summary>
    private sealed record Habit(BacnetDevice Device, int Batch, DateTimeOffset Since, int First);

    private readonly ConcurrentDictionary<Guid, Habit> habits = [];

    /// <summary>採集中的設備目前沒有在用的連線；使用時取出，用完放回，同一條連線不會同時使用。</summary>
    private readonly ConcurrentDictionary<BacnetDevice, BacnetClient> idle = [];
    private volatile HashSet<BacnetDevice> kept = [];

    /// <summary>設定持續採集的設備：讀取後保留連線供下一輪沿用；重新開啟的成本比讀取高，設備多時會占滿處理器。</summary>
    public void Keep(IEnumerable<BacnetDevice> devices)
    {
        kept = [.. devices];
        CloseUnneeded();
    }

    public void Dispose()
    {
        kept = [];
        CloseUnneeded();
    }

    private void CloseUnneeded()
    {
        foreach (BacnetDevice device in idle.Keys.Where(device => !kept.Contains(device)))
        {
            if (idle.TryRemove(device, out BacnetClient? client))
            {
                client.Dispose();
            }
        }
    }

    /// <summary>
    /// 讀取同一台設備的物件，結果順序與 <paramref name="points"/> 相同；沒回應、連不上或回應錯誤時回傳原因，不拋出例外。
    /// 設備不接受合併讀取時自動縮小數量，最後逐一讀取。等待回應時不佔用執行緒，上百台設備可同時讀取。
    /// </summary>
    public async Task<IReadOnlyList<BacnetRead>> TryReadAsync(BacnetDevice device, IReadOnlyList<BacnetPoint> points,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        BacnetRead[] reads = new BacnetRead[points.Count];
        BacnetClient? client = null;
        bool reusable = false;
        try
        {
            if (!idle.TryRemove(device, out client))
            {
                client = OpenClient(device);
            }

            await ReadAllAsync(new Session(client, Address(device), points, reads, cancellationToken), device);
            reusable = reads.Any(read => read.Failure?.Kind != CommunicationFailure.Timeout);
        }
        catch (Exception error) when (error is IOException or SocketException)
        {
            // 連不上：還沒讀到的物件都是同一個原因
            BacnetRead failed = Failed(error);
            for (int index = 0; index < reads.Length; index++)
            {
                reads[index] = reads[index] == default ? failed : reads[index];
            }
        }
        finally
        {
            // 沒有回應時下次重新開啟，本機網路改變後才能恢復
            if (client is not null && !(reusable && kept.Contains(device) && idle.TryAdd(device, client)))
            {
                client.Dispose();
            }
        }

        return reads;
    }

    /// <summary>一次讀取期間共用的連線、物件與結果。</summary>
    private sealed record Session(BacnetClient Client, BacnetAddress Address, IReadOnlyList<BacnetPoint> Points,
        BacnetRead[] Reads, CancellationToken Token);

    private async Task ReadAllAsync(Session session, BacnetDevice device)
    {
        DateTimeOffset now = clock.GetUtcNow();
        Habit habit = habits.TryGetValue(device.DeviceId, out Habit? known) && known.Device == device
            ? known
            : new Habit(device, LargestBatch, now, 0);
        if (habit.Batch < LargestBatch && now - habit.Since >= RetryLargest)
        {
            habit = habit with { Batch = LargestBatch };
        }

        int next = 0, batch = session.Points.Count > 1 ? habit.Batch : 1;
        bool silent = false;
        while (next < session.Points.Count && batch > 1)
        {
            session.Token.ThrowIfCancellationRequested();
            int count = Math.Min(batch, session.Points.Count - next);
            try
            {
                await ReadBatchAsync(session, next, count);
                next += count;
            }
            catch (TimeoutException)
            {
                // 可能是設備離線，也可能是不認得合併讀取：由逐一讀取分辨
                silent = true;
                batch = 1;
            }
            catch (Exception error) when (IsDeviceError(error))
            {
                batch = batch > SmallerBatch ? SmallerBatch : 1;
                habit = habit with { Batch = batch, Since = now };
            }
        }

        if (next < session.Points.Count)
        {
            (bool answered, int first) = await ReadEachAsync(session, next, habit.First);
            habit = habit with { First = first };
            if (silent && answered)
            {
                habit = habit with { Batch = 1, Since = now };
            }
        }

        habits[device.DeviceId] = habit;
    }

    /// <summary>
    /// 逐一讀取第 <paramref name="start"/> 個以後的物件。設備沒有回應時其餘標示逾時，下次改由後面的物件試起，
    /// 才不會因為前面的物件不存在而一直讀不到其他物件。
    /// </summary>
    private static async Task<(bool Answered, int First)> ReadEachAsync(Session session, int start, int first)
    {
        int count = session.Points.Count - start, silent = 0;
        int offset = first >= start && first < session.Points.Count ? first - start : 0;
        int? answered = null;
        for (int step = 0; step < count; step++)
        {
            session.Token.ThrowIfCancellationRequested();
            int index = start + (offset + step) % count;
            BacnetRead read = session.Reads[index] = await ReadOneAsync(session, index);
            if (read.Failure?.Kind != CommunicationFailure.Timeout)
            {
                answered ??= index;
                silent = 0;
                continue;
            }

            if (++silent < MaxSilent)
            {
                continue;
            }

            // 有回應過的物件仍有回應時，只是這幾個物件不存在
            if (answered is int alive && (await ReadOneAsync(session, alive)).Failure?.Kind != CommunicationFailure.Timeout)
            {
                silent = 0;
                continue;
            }

            for (int rest = step + 1; rest < count; rest++)
            {
                session.Reads[start + (offset + rest) % count] = read;
            }

            return (answered is not null, start + (offset + step + 1) % count);
        }

        return (answered is not null, answered ?? start);
    }

    private static async Task ReadBatchAsync(Session session, int start, int count)
    {
        BacnetReadAccessSpecification[] requests = [.. session.Points.Skip(start).Take(count).Select(point =>
            new BacnetReadAccessSpecification(Object(point),
                [new BacnetPropertyReference((BacnetPropertyIds)point.PropertyId, WholeProperty)]))];
        IList<BacnetReadAccessResult> results = await RequestAsync(session,
            () => session.Client.BeginReadPropertyMultipleRequest(session.Address, requests, waitForTransmit: true),
            result =>
            {
                session.Client.EndReadPropertyMultipleRequest(result, out IList<BacnetReadAccessResult> found, out Exception? error);
                return (found, error);
            });
        ILookup<(BacnetObjectId, uint), IList<BacnetValue>> values = results
            .SelectMany(result => result.values.Select(item => (Key: (result.objectIdentifier, item.property.propertyIdentifier), item.value)))
            .ToLookup(item => item.Key, item => item.value);
        for (int index = start; index < start + count; index++)
        {
            BacnetPoint point = session.Points[index];
            session.Reads[index] = Convert(values[(Object(point), (uint)point.PropertyId)].FirstOrDefault());
        }
    }

    private static async Task<BacnetRead> ReadOneAsync(Session session, int index)
    {
        BacnetPoint point = session.Points[index];
        try
        {
            return Convert(await RequestAsync(session,
                () => session.Client.BeginReadPropertyRequest(session.Address, Object(point),
                    (BacnetPropertyIds)point.PropertyId, waitForTransmit: true),
                result =>
                {
                    session.Client.EndReadPropertyRequest(result, out IList<BacnetValue> found, out Exception? error);
                    return (found, error);
                }));
        }
        catch (Exception error) when (error is TimeoutException || IsDeviceError(error))
        {
            return Failed(error);
        }
    }

    /// <summary>送出要求並等待回應，等待時不佔用執行緒；沒有回應時重送一次，仍沒有則為逾時。</summary>
    private static async Task<T> RequestAsync<T>(Session session, Func<IAsyncResult> send,
        Func<IAsyncResult, (T Value, Exception? Error)> read)
    {
        for (int attempt = 0; attempt <= session.Client.Retries; attempt++)
        {
            using BacnetAsyncResult result = (BacnetAsyncResult)send();
            if (await result.GetResultOrTimeout(session.Client.Timeout, session.Token))
            {
                (T value, Exception? error) = read(result);
                return error is null ? value : throw error;
            }
        }

        throw new TimeoutException("BACnet/IP did not respond.");
    }

    private static BacnetRead Convert(IList<BacnetValue>? values)
    {
        double? number = values is [{ Value: var value }] ? value switch
        {
            bool item => item ? 1 : 0,
            int item => item,
            uint item => item,
            float item => item,
            double item => item,
            _ => null
        } : null;
        return number is double finite && double.IsFinite(finite)
            ? new BacnetRead(finite, null, null)
            : Failed(new InvalidDataException("The BACnet/IP property did not contain a finite scalar."));
    }

    private static BacnetRead Failed(Exception error) => new(null, new CommunicationFailure(error switch
    {
        TimeoutException => CommunicationFailure.Timeout,
        IOException or SocketException => CommunicationFailure.ConnectionFailed,
        _ => CommunicationFailure.DeviceError
    }, null), error);

    /// <summary>套件以 Exception 本身回報設備的錯誤回應。</summary>
    private static bool IsDeviceError(Exception error) => error.GetType() == typeof(Exception);

    [SuppressMessage("Performance", "CA1822", Justification = "以 DI 注入的通訊驅動，保留執行個體方法以便替換與測試")]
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
