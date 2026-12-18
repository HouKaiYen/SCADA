using Microsoft.Extensions.Time.Testing;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Tests.Equipment;

public sealed class EquipmentEditLockServiceTests
{
    private static readonly Guid Ahu01 = Guid.NewGuid();
    private static readonly Guid Ahu02 = Guid.NewGuid();
    private readonly FakeTimeProvider clock = new();
    private readonly EquipmentEditLockService locks;

    public EquipmentEditLockServiceTests() => locks = new EquipmentEditLockService(clock);

    [Fact]
    public void NobodyHoldingMeansTheFirstClaimerGetsIt()
    {
        EditLockResult result = locks.Claim(Ahu01, "wang", "tab-1");

        Assert.True(result.Held);
        Assert.Equal("wang", result.Holder.User);
    }

    [Fact]
    public void SecondClaimerIsToldWhoHoldsIt()
    {
        locks.Claim(Ahu01, "wang", "tab-1");

        EditLockResult result = locks.Claim(Ahu01, "li", "tab-2");

        Assert.False(result.Held);
        Assert.Equal("wang", result.Holder.User);
    }

    [Fact]
    public void ConcurrentClaimsLetExactlyOneWin()
    {
        int winners = 0;
        Parallel.For(0, 50, index =>
        {
            if (locks.Claim(Ahu01, $"user-{index}", $"tab-{index}").Held)
            {
                Interlocked.Increment(ref winners);
            }
        });

        Assert.Equal(1, winners);
    }

    [Fact]
    public void LocksOfDifferentEquipmentDoNotBlockEachOther()
    {
        locks.Claim(Ahu01, "wang", "tab-1");

        Assert.True(locks.Claim(Ahu02, "li", "tab-2").Held);
    }

    [Fact]
    public void SameAccountInAnotherTabCountsAsSomeoneElse()
    {
        locks.Claim(Ahu01, "wang", "tab-1");

        EditLockResult result = locks.Claim(Ahu01, "wang", "tab-2");

        Assert.False(result.Held);
        Assert.Equal("tab-1", result.Holder.Client);
    }

    [Fact]
    public void HolderRenewingExtendsTheDeadline()
    {
        locks.Claim(Ahu01, "wang", "tab-1");
        clock.Advance(TimeSpan.FromMinutes(4));
        Assert.True(locks.Claim(Ahu01, "wang", "tab-1").Held);

        clock.Advance(TimeSpan.FromMinutes(4));

        Assert.False(locks.Claim(Ahu01, "li", "tab-2").Held);
    }

    [Fact]
    public void LockExpiresAfterFiveMinutesWithoutActivity()
    {
        locks.Claim(Ahu01, "wang", "tab-1");

        clock.Advance(TimeSpan.FromMinutes(5));

        Assert.True(locks.Claim(Ahu01, "li", "tab-2").Held);
    }

    [Fact]
    public void ReleaseLetsOthersTakeOver()
    {
        locks.Claim(Ahu01, "wang", "tab-1");

        locks.Release(Ahu01, "wang", "tab-1");

        Assert.True(locks.Claim(Ahu01, "li", "tab-2").Held);
    }

    [Fact]
    public void ReleaseByNonHolderChangesNothing()
    {
        locks.Claim(Ahu01, "wang", "tab-1");

        locks.Release(Ahu01, "li", "tab-2");

        Assert.False(locks.Claim(Ahu01, "li", "tab-2").Held);
    }

    [Fact]
    public void TakeOverMovesTheLockAndTheOldHolderCanNoLongerRenew()
    {
        locks.Claim(Ahu01, "wang", "tab-1");

        EditLockResult taken = locks.TakeOver(Ahu01, "admin", "tab-9");

        Assert.True(taken.Held);
        EditLockResult renewed = locks.Claim(Ahu01, "wang", "tab-1");
        Assert.False(renewed.Held);
        Assert.Equal("admin", renewed.Holder.User);
    }

    [Fact]
    public void ListShowsOnlyLiveLocks()
    {
        locks.Claim(Ahu01, "wang", "tab-1");
        clock.Advance(TimeSpan.FromMinutes(3));
        locks.Claim(Ahu02, "li", "tab-2");
        clock.Advance(TimeSpan.FromMinutes(3));

        IReadOnlyList<EditLock> live = locks.List();

        EditLock only = Assert.Single(live);
        Assert.Equal(Ahu02, only.EquipmentId);
        Assert.Equal("li", only.User);
    }

    [Fact]
    public void GuardWritePassesWhenNobodyHoldsAndRegistersTheWriter()
    {
        Assert.Null(locks.GuardWrite(Ahu01, "wang", "tab-1"));

        Assert.False(locks.Claim(Ahu01, "li", "tab-2").Held);
    }

    [Fact]
    public void GuardWriteReportsTheHolderWhenSomeoneElseHoldsIt()
    {
        locks.Claim(Ahu01, "wang", "tab-1");

        EditLock? blocking = locks.GuardWrite(Ahu01, "li", "tab-2");

        Assert.Equal("wang", blocking?.User);
    }
}
