using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication;
using System.Reflection;
using Microsoft.Extensions.Time.Testing;
using NModbus;

namespace Scada.Server.Tests.Communication;

/// <summary>斷線設備不拖慢同線設備：判斷斷線、跳過與再試。</summary>
public sealed class SilentStationsTests
{
    private readonly FakeTimeProvider clock = new(new DateTimeOffset(2026, 12, 27, 0, 0, 0, TimeSpan.Zero));
    private readonly SilentStations stations = new();
    private readonly List<(int Unit, int Start, int Count)> asked = [];
    private readonly HashSet<int> offline = [];
    private readonly HashSet<(int Unit, int Start)> silent = [];
    private readonly ModbusDevice[] devices;
    private static readonly int[] Addresses = [0, 1, 100, 101];
    private byte? gatewayCode;
    private ModbusConnection connection = new(Guid.NewGuid(), "tcp", "127.0.0.1", 502, null, null, null, null, null, 1000, 0)
    {
        RetryAfterSeconds = 10
    };

    public SilentStationsTests() =>
        devices = [.. Enumerable.Range(1, 2).Select(unit => new ModbusDevice(Guid.NewGuid(), connection.Id, "tcp", unit) { RegisterBlock = 4 })];

    /// <summary>斷線設備只問一段，其餘位址不再等待；時間到之前都不問它。</summary>
    [Fact]
    public async Task SilentStationIsSkippedUntilTheRetryTime()
    {
        await RoundAsync(1, 2);
        offline.Add(2);

        // 一段沒有回應時改問曾回應過的另一段，仍沒有才算斷線
        await AssertAsksAsync(1, 1, 2, 2);
        await AssertAsksAsync(1, 1, 2);
        clock.Advance(TimeSpan.FromSeconds(9));
        IReadOnlyList<ModbusBatchReader.Result> skipped = await ResultsAsync(1, 2);
        Assert.Equal([1, 1], Units());
        Assert.Equal([1d, 1, 1, 1, null, null, null, null], skipped.Select(result => result.Value));
        Assert.All(skipped.Skip(4), result => Assert.Equal(CommunicationFailure.Timeout, result.Failure?.Kind));

        clock.Advance(TimeSpan.FromSeconds(1));
        await AssertAsksAsync(1, 1, 2);
        await AssertAsksAsync(1, 1);
    }

    /// <summary>序列線偶爾漏回應一次很常見，下一輪就恢復，不等待重試時間。</summary>
    [Fact]
    public async Task OneMissedRoundDoesNotSkipTheStation()
    {
        await RoundAsync(1, 2);
        offline.Add(2);
        await RoundAsync(1, 2);
        offline.Clear();

        Assert.DoesNotContain(await ResultsAsync(1, 2), result => result.Value is null);
    }

    [Fact]
    public async Task RecoveredStationIsReadCompletelyAtTheRetry()
    {
        await LoseSecondAsync();
        offline.Clear();
        Assert.Contains(await ResultsAsync(1, 2), result => result.Value is null);
        clock.Advance(TimeSpan.FromSeconds(10));

        IReadOnlyList<ModbusBatchReader.Result> results = await ResultsAsync(1, 2);

        Assert.DoesNotContain(results, result => result.Value is null);
        await AssertAsksAsync(1, 1, 2, 2);
    }

    /// <summary>從未回應過的設備各次輪流問不同段，恢復後即使第一段不存在也能發現。</summary>
    [Fact]
    public async Task StationThatNeverAnsweredIsFoundThroughAnyBlock()
    {
        offline.Add(2);
        await AssertAsksAsync(1, 1, 2, 2);
        await RoundAsync(1, 2);
        offline.Clear();
        silent.Add((2, 0));
        double?[] values = [];
        for (int attempt = 0; attempt < 2; attempt++)
        {
            clock.Advance(TimeSpan.FromSeconds(10));
            values = [.. (await ResultsAsync(1, 2)).Select(result => result.Value)];
        }

        Assert.Equal([1d, 1, 1, 1, null, null, 1, 1], values);
    }

    /// <summary>只有一段不回應時，其他段每輪照常讀取。</summary>
    [Fact]
    public async Task OneSilentBlockDoesNotStopTheStation()
    {
        await RoundAsync(1, 2);
        silent.Add((2, 0));

        for (int round = 0; round < 3; round++)
        {
            Assert.Equal([1d, 1, 1, 1, null, null, 1, 1], (await ResultsAsync(1, 2)).Select(result => result.Value));
        }
    }

    /// <summary>整條連線都沒有回應時沒有設備需要保護，每輪照常再試。</summary>
    [Fact]
    public async Task NothingIsSkippedWhenNobodyAnswers()
    {
        await RoundAsync(1, 2);
        offline.UnionWith([1, 2]);
        await RoundAsync(1, 2);

        await RoundAsync(1, 2);
        Assert.Equal([1, 2], asked.Select(item => item.Unit).Distinct());
        offline.Clear();
        Assert.DoesNotContain(await ResultsAsync(1, 2), result => result.Value is null);
    }

    /// <summary>先斷線的設備跳過期間，其他設備也全部斷線時，不再等待剩餘的跳過時間。</summary>
    [Fact]
    public async Task SkippedStationIsAskedAgainWhenTheOthersStopAnswering()
    {
        await LoseSecondAsync();
        offline.Add(1);
        await RoundAsync(1, 2);

        await RoundAsync(1, 2);
        Assert.Contains(2, Units());
    }

    /// <summary>閘道回覆「目標設備沒有回應」時不逐一詢問每個位址。</summary>
    [Theory]
    [InlineData(10)]
    [InlineData(11)]
    public async Task GatewayReplyForASilentStationIsNotReadAddressByAddress(byte code)
    {
        await RoundAsync(1, 2);
        gatewayCode = code;
        offline.Add(2);

        await AssertAsksAsync(1, 1, 2, 2);
        await AssertAsksAsync(1, 1, 2);
        await AssertAsksAsync(1, 1);
    }

    [Fact]
    public async Task ChangedConnectionIsTriedAtOnce()
    {
        await LoseSecondAsync();
        offline.Clear();
        connection = connection with { TimeoutMs = 2000 };

        Assert.DoesNotContain(await ResultsAsync(1, 2), result => result.Value is null);
    }

    /// <summary>第二台設備連續兩輪沒有回應，開始跳過。</summary>
    private async Task LoseSecondAsync()
    {
        await RoundAsync(1, 2);
        offline.Add(2);
        await RoundAsync(1, 2);
        await RoundAsync(1, 2);
    }

    private int[] Units() => [.. asked.Select(item => item.Unit)];

    private async Task RoundAsync(params int[] units) => await ResultsAsync(units);

    /// <summary>兩台設備讀一輪，依序詢問的站號與預期相同。</summary>
    private async Task AssertAsksAsync(params int[] expected)
    {
        await RoundAsync(1, 2);
        Assert.Equal(expected, Units());
    }

    /// <summary>每台設備讀兩段（0–1 與 100–101），值固定為 1。</summary>
    private Task<IReadOnlyList<ModbusBatchReader.Result>> ResultsAsync(params int[] units)
    {
        asked.Clear();
        ModbusBatchReader.Request[] requests = [.. devices.Where(device => units.Contains(device.UnitId)).SelectMany(device =>
            Addresses.Select(address => new ModbusBatchReader.Request(Guid.NewGuid(), device,
                new ModbusPoint(Guid.NewGuid(), "holdingRegister", address))))];
        return ModbusBatchReader.ReadAsync(AskAsync, connection, requests, stations, clock, (_, _) => { });
    }

    /// <summary>設備回覆的例外碼；套件沒有公開建立方式。</summary>
    private static SlaveException SlaveError(byte code) => (SlaveException)Activator.CreateInstance(typeof(SlaveException),
        BindingFlags.Instance | BindingFlags.NonPublic, null,
        [Activator.CreateInstance(typeof(SlaveException).Assembly.GetType("NModbus.Message.SlaveExceptionResponse")!,
            BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic, null, [(byte)2, (byte)0x83, code], null)], null)!;

    private Task<int[]> AskAsync(ModbusDevice device, string area, int start, int count)
    {
        asked.Add((device.UnitId, start, count));
        if (offline.Contains(device.UnitId) || silent.Contains((device.UnitId, start)))
        {
            throw gatewayCode is { } code ? SlaveError(code) : new TimeoutException();
        }
        return Task.FromResult(Enumerable.Repeat(1, count).ToArray());
    }
}
