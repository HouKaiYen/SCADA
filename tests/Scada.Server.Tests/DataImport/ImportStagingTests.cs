using Microsoft.Extensions.Caching.Memory;
using Scada.Server.Modules;
using Scada.Server.Modules.DataImport;

namespace Scada.Server.Tests.DataImport;

/// <summary>兩段式匯入的暫存：同一筆只能套用成功一次，沒成功可以再試。</summary>
public sealed class ImportStagingTests
{
    [Fact]
    public async Task AppliesOnceAndAllowsRetryAfterRejection()
    {
        using MemoryCache cache = new(new MemoryCacheOptions());
        ImportStaging staging = new(cache);
        Guid id = Guid.NewGuid();
        staging.Keep(id, "內容");

        Assert.Equal(OperationStatus.Invalid,
            (await staging.ApplyAsync<string>(id, _ => Task.FromResult(OperationResult.Invalid))).Status);
        Assert.Equal(OperationStatus.Completed,
            (await staging.ApplyAsync<string>(id, content => Task.FromResult(OperationResult.Completed(content)))).Status);
        Assert.Equal(OperationStatus.Conflict,
            (await staging.ApplyAsync<string>(id, content => Task.FromResult(OperationResult.Completed(content)))).Status);
        Assert.Equal(OperationStatus.Missing,
            (await staging.ApplyAsync<int[]>(id, _ => Task.FromResult(OperationResult.Applied))).Status);
    }
}
