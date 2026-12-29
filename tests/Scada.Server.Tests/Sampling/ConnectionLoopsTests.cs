using Scada.Server.Modules.Sampling.Acquisition;
using Scada.Server.Modules.Sampling;
using Microsoft.Extensions.Time.Testing;

namespace Scada.Server.Tests.Sampling;

public sealed class ConnectionLoopsTests
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(10);
    private readonly Guid fast = Guid.NewGuid();
    private readonly Guid slow = Guid.NewGuid();
    private readonly FakeTimeProvider clock = new();
    private readonly List<Exception> errors = [];

    [Fact]
    public async Task EachConnectionReadsAgainAfterItsOwnPause()
    {
        await using ConnectionLoops<int> loops = Create();
        TaskCompletionSource<int> answer = new();
        int read = 0;
        loops.Run(new Dictionary<Guid, ConnectionLoops<int>.Job>
        {
            [fast] = new(_ => Task.FromResult(++read), _ => TimeSpan.FromMilliseconds(100)),
            [slow] = new(_ => answer.Task, _ => TimeSpan.Zero)
        });

        Assert.Equal([(fast, 1)], await NextAsync(loops));
        clock.Advance(TimeSpan.FromMilliseconds(99));
        await Task.Delay(50);
        Assert.Empty(loops.Take());
        clock.Advance(TimeSpan.FromMilliseconds(1));
        Assert.Equal([(fast, 2)], await NextAsync(loops));

        answer.SetResult(9);
        Assert.Contains((slow, 9), await NextAsync(loops));
    }

    [Fact]
    public async Task NewSettingsApplyWithoutWaitingForTheOldPause()
    {
        await using ConnectionLoops<string> loops = new(clock, (error, _) => errors.Add(error));
        loops.Run(new Dictionary<Guid, ConnectionLoops<string>.Job>
        {
            [fast] = new(_ => Task.FromResult("舊"), _ => TimeSpan.FromMinutes(1))
        });
        Assert.Equal([(fast, "舊")], await NextAsync(loops));

        loops.Run(new Dictionary<Guid, ConnectionLoops<string>.Job>
        {
            [fast] = new(_ => Task.FromResult("新"), _ => TimeSpan.FromMinutes(1))
        });
        Assert.Equal([(fast, "新")], await NextAsync(loops));
    }

    [Fact]
    public async Task RemovedConnectionsStopReading()
    {
        await using ConnectionLoops<int> loops = Create();
        int read = 0;
        loops.Run(new Dictionary<Guid, ConnectionLoops<int>.Job>
        {
            [fast] = new(_ => Task.FromResult(++read), _ => TimeSpan.FromMilliseconds(100))
        });
        await NextAsync(loops);

        loops.Run(new Dictionary<Guid, ConnectionLoops<int>.Job>());
        clock.Advance(TimeSpan.FromSeconds(5));
        await Task.Delay(50);
        Assert.Equal(1, read);
    }

    [Fact]
    public async Task UnexpectedErrorsAreReportedAndReadingContinues()
    {
        await using ConnectionLoops<int> loops = Create();
        int read = 0;
        loops.Run(new Dictionary<Guid, ConnectionLoops<int>.Job>
        {
            [fast] = new(_ => ++read == 1 ? throw new InvalidOperationException("壞掉") : Task.FromResult(read), _ => TimeSpan.Zero)
        });

        for (int wait = 0; wait < 100 && errors.Count == 0; wait++)
        {
            await Task.Delay(20);
        }

        Assert.IsType<InvalidOperationException>(Assert.Single(errors));
        await Task.Delay(50);
        clock.Advance(ConnectionLoops<int>.AfterError);
        Assert.Equal((fast, 2), (await NextAsync(loops))[0]);
        await loops.DisposeAsync();
    }

    [Fact]
    public async Task ReadingWaitsWhenResultsAreNotProcessed()
    {
        await using ConnectionLoops<int> loops = Create();
        int read = 0;
        loops.Run(new Dictionary<Guid, ConnectionLoops<int>.Job>
        {
            [fast] = new(_ => Task.FromResult(++read), _ => TimeSpan.Zero)
        });

        for (int wait = 0; wait < 250 && Volatile.Read(ref read) <= ConnectionLoops<int>.Capacity; wait++)
        {
            await Task.Delay(20);
        }

        await Task.Delay(100);
        Assert.Equal(ConnectionLoops<int>.Capacity + 1, Volatile.Read(ref read));
        Assert.Equal(ConnectionLoops<int>.Capacity, loops.Take().Count);
    }

    private ConnectionLoops<int> Create() => new(clock, (error, _) => errors.Add(error));

    private static async Task<IReadOnlyList<(Guid, T)>> NextAsync<T>(ConnectionLoops<T> loops)
    {
        Assert.True(await loops.WaitAsync(Patience, TimeProvider.System, default), "沒有讀到");
        return loops.Take();
    }
}
