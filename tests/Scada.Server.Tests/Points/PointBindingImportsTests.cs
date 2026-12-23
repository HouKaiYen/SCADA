using System.Text.Json.Nodes;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Time.Testing;
using Scada.Server.Modules;
using Scada.Server.Modules.Points;

namespace Scada.Server.Tests.Points;

public sealed class PointBindingImportsTests
{
    private static readonly PointBindingImport.Row[] Rows = [new(2, Guid.NewGuid().ToString(), "old", "new")];
    private readonly FakeTimeProvider clock = new();
    private readonly FakeTarget target = new();
    private readonly PointBindingImports imports;

    public PointBindingImportsTests()
    {
        imports = new PointBindingImports(target, new MemoryCache(Options.Create(new MemoryCacheOptions())), clock);
    }

    [Fact]
    public async Task CreatingChecksWithoutApplyingAndReturnsAPreviewId()
    {
        OperationResult created = await imports.CreateAsync("modbus", Rows, CancellationToken.None);

        Assert.Equal(OperationStatus.Created, created.Status);
        JsonObject body = Assert.IsType<JsonObject>(created.Data);
        Assert.NotEqual(Guid.Empty, Guid.Parse((string)body["id"]!));
        Assert.Equal("preview", (string)body["status"]!);
        Assert.True((bool)body["valid"]!);
        Assert.Equal([null], target.Actors);
    }

    [Fact]
    public async Task ApplyingUsesTheCheckedRowsAndReportsApplied()
    {
        Guid id = await CreateAsync();

        OperationResult applied = await imports.ApplyAsync(id, "admin", CancellationToken.None);

        Assert.Equal(OperationStatus.Completed, applied.Status);
        Assert.Equal("applied", (string)((JsonObject)applied.Data!)["status"]!);
        Assert.Equal(["admin"], target.Actors.Where(actor => actor is not null));
        Assert.Same(Rows, target.LastRows);
        Assert.Equal("modbus", target.LastProtocol);
    }

    [Fact]
    public async Task ApplyingAfterThirtyMinutesIsMissingAndChangesNothing()
    {
        Guid id = await CreateAsync();
        clock.Advance(TimeSpan.FromMinutes(30));

        OperationResult applied = await imports.ApplyAsync(id, "admin", CancellationToken.None);

        Assert.Equal(OperationStatus.Missing, applied.Status);
        Assert.DoesNotContain("admin", target.Actors);
    }

    [Fact]
    public async Task ApplyingJustBeforeThirtyMinutesStillWorks()
    {
        Guid id = await CreateAsync();
        clock.Advance(TimeSpan.FromMinutes(29) + TimeSpan.FromSeconds(59));

        Assert.Equal(OperationStatus.Completed, (await imports.ApplyAsync(id, "admin", CancellationToken.None)).Status);
    }

    [Fact]
    public async Task UnknownIdIsMissing()
    {
        OperationResult applied = await imports.ApplyAsync(Guid.NewGuid(), "admin", CancellationToken.None);

        Assert.Equal(OperationStatus.Missing, applied.Status);
    }

    [Fact]
    public async Task FormalDataChangedSinceCreationIsAConflictAndCanBeRetried()
    {
        Guid id = await CreateAsync();
        target.FormalDataChanged = true;

        OperationResult applied = await imports.ApplyAsync(id, "admin", CancellationToken.None);

        Assert.Equal(OperationStatus.Conflict, applied.Status);
        target.FormalDataChanged = false;
        Assert.Equal(OperationStatus.Completed, (await imports.ApplyAsync(id, "admin", CancellationToken.None)).Status);
    }

    [Fact]
    public async Task ApplyingTwiceRejectsTheSecondAttempt()
    {
        Guid id = await CreateAsync();
        await imports.ApplyAsync(id, "admin", CancellationToken.None);

        OperationResult second = await imports.ApplyAsync(id, "admin", CancellationToken.None);

        Assert.Equal(OperationStatus.Conflict, second.Status);
        Assert.Single(target.Actors, actor => actor == "admin");
    }

    [Fact]
    public async Task ConcurrentAppliesLetExactlyOneProceedAndRejectTheOtherAsConflict()
    {
        Guid id = await CreateAsync();
        target.ApplyDelay = TimeSpan.FromMilliseconds(100);

        OperationResult[] results = await Task.WhenAll(
            Task.Run(() => imports.ApplyAsync(id, "admin", CancellationToken.None)),
            Task.Run(() => imports.ApplyAsync(id, "admin", CancellationToken.None)));

        Assert.Single(results, result => result.Status == OperationStatus.Completed);
        Assert.Single(results, result => result.Status == OperationStatus.Conflict);
        Assert.Single(target.Actors, actor => actor == "admin");
    }

    [Fact]
    public async Task AnApplyInProgressRejectsAnotherApply()
    {
        Guid id = await CreateAsync();
        TaskCompletionSource gate = new(TaskCreationOptions.RunContinuationsAsynchronously);
        target.ApplyGate = gate.Task;
        Task<OperationResult> first = imports.ApplyAsync(id, "admin", CancellationToken.None);

        OperationResult second = await imports.ApplyAsync(id, "admin", CancellationToken.None);
        gate.SetResult();

        Assert.Equal(OperationStatus.Conflict, second.Status);
        Assert.Equal(OperationStatus.Completed, (await first).Status);
    }

    private async Task<Guid> CreateAsync()
    {
        OperationResult created = await imports.CreateAsync("modbus", Rows, CancellationToken.None);
        return Guid.Parse((string)((JsonObject)created.Data!)["id"]!);
    }

    private sealed class FakeTarget : IPointBindingImportTarget
    {
        public List<string?> Actors { get; } = [];
        public bool FormalDataChanged { get; set; }
        public TimeSpan ApplyDelay { get; set; }
        public Task? ApplyGate { get; set; }
        public IReadOnlyList<PointBindingImport.Row>? LastRows { get; private set; }
        public string? LastProtocol { get; private set; }

        public async Task<OperationResult> ImportAsync(string? protocol, IReadOnlyList<PointBindingImport.Row> rows, string? actor,
            CancellationToken token)
        {
            if (actor is not null)
            {
                await (ApplyGate ?? Task.CompletedTask);
                await Task.Delay(ApplyDelay, token);
            }


            LastRows = rows;
            LastProtocol = protocol;
            if (actor is not null && FormalDataChanged)
            {
                return new OperationResult(OperationStatus.Conflict, new { valid = false, published = false });
            }
            lock (Actors)
            {
                Actors.Add(actor);
            }

            return OperationResult.Completed(new { valid = true, published = actor is not null });
        }
    }
}
