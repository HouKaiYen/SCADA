using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Scada.Server.Database;
using Scada.Server.Modules;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;
using Scada.Server.Modules.Site;
using Scada.Server.Tests.Database;

namespace Scada.Server.Tests.EquipmentControl.VirtualButtons;

public sealed class VirtualButtonSavePostgresTests
{
    [SkippableFact]
    public async Task ChangingTheKindKeepsTheStateWhenSomeoneElseSavedFirst()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        Guid id = Guid.NewGuid();
        await SeedAsync(temporary, id);
        await using ScadaDbContext database = temporary.Open();
        // 檢查修訂號之後、存檔之前，另一人先更新
        database.SavingChanges += (_, _) =>
        {
            using ScadaDbContext other = temporary.Open();
            other.Set<VirtualButton>().ExecuteUpdate(update => update.SetProperty(item => item.Revision, item => item.Revision + 1));
        };
        // 儲存失敗時不會用到權限、工作階段、連動與控制
        VirtualButtonService service = new(database, null!, null!, new ConfigurationBuilder().Build(), null!, null!);

        OperationResult result = await service.SaveAsync(id, new VirtualButtonInput(1, "全棟全開", VirtualButtonKinds.Button,
            "lighting", new ButtonPlacement(VirtualButtonKinds.SubsystemScope)), new ClaimsPrincipal(), CancellationToken.None);

        Assert.Equal(OperationStatus.Conflict, result.Status);
        await using ScadaDbContext check = temporary.Open();
        Assert.True((await check.Set<VirtualButtonState>().SingleAsync(state => state.ButtonId == id)).On);
        Assert.Equal(VirtualButtonKinds.Switch, (await check.Set<VirtualButton>().SingleAsync()).Kind);
    }

    private static async Task SeedAsync(TemporaryDatabase temporary, Guid id)
    {
        await using ScadaDbContext database = temporary.Open();
        SiteSubsystem? lighting = await database.Set<SiteSubsystem>().SingleOrDefaultAsync(item => item.Id == "lighting");
        if (lighting is null)
        {
            database.Add(new SiteSubsystem("lighting", true));
        }
        else
        {
            database.Entry(lighting).CurrentValues.SetValues(lighting with { Enabled = true });
        }
        database.Add(new VirtualButton
        {
            Id = id,
            Name = "全棟全開",
            Kind = VirtualButtonKinds.Switch,
            SubsystemId = "lighting",
            Scope = VirtualButtonKinds.SubsystemScope,
            Revision = 1
        });
        await database.SaveChangesAsync();
        database.Add(new VirtualButtonState { ButtonId = id, On = true, ChangedBy = "測試", ChangedAt = DateTimeOffset.UtcNow });
        await database.SaveChangesAsync();
    }
}
