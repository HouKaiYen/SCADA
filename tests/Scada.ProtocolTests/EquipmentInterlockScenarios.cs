using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.Accounts.Roles;

internal static class EquipmentInterlockScenarios
{
    public static void Run()
    {
        Guid first = Guid.NewGuid();
        Guid second = Guid.NewGuid();
        InterlockCondition[] conditions = [new(first, "equal", 1), new(second, "greaterThan", 10)];
        Dictionary<Guid, double> values = new() { [first] = 1 };
        Expect(EquipmentInterlockEvaluation.Evaluate(conditions, false, values) == true);
        Expect(EquipmentInterlockEvaluation.Evaluate(conditions, true, values) is null);
        values[second] = 11;
        Expect(EquipmentInterlockEvaluation.Evaluate(conditions, true, values) == true);
        Expect(EquipmentInterlockEvaluation.ShouldDispatch(false, true));
        Expect(!EquipmentInterlockEvaluation.ShouldDispatch(true, true));
        Expect(!EquipmentInterlockEvaluation.ShouldDispatch(true, null));
        values[second] = 9;
        Expect(EquipmentInterlockEvaluation.Evaluate(conditions, true, values) == false);
        Console.WriteLine("PASS: equipment-control / all, any, unknown and transition deduplication");
    }

    public static async Task VerifyPostgresAsync(string connection)
    {
        using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(20));
        CancellationToken token = timeout.Token;
        Guid source = Guid.NewGuid();
        Guid first = Guid.NewGuid();
        Guid second = Guid.NewGuid();
        Guid ruleId = Guid.NewGuid();
        Guid ventilation = Guid.NewGuid();
        Guid lighting = Guid.NewGuid();
        IConfiguration configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            [$"EquipmentControl:Points:{first}:Writable"] = "true",
            [$"EquipmentControl:Points:{first}:ManualActions:set-level"] = "5",
            [$"EquipmentControl:Points:{second}:Writable"] = "true"
        }).Build();
        ServiceCollection services = new();
        services.AddLogging();
        services.AddDbContext<ScadaDbContext>(options => options.UseNpgsql(connection));
        services.AddScoped<RoleAccess>();
        await using ServiceProvider provider = services.BuildServiceProvider();
        await using AsyncServiceScope scope = provider.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        await database.Database.MigrateAsync(token);
        string operatorName = $"fixture-{ruleId:N}";
        database.Accounts.Add(new ScadaDbContext.Account { Username = operatorName, PasswordHash = "fixture", Role = "operator" });
        database.Add(new RoleGrant("operator", "manual-control", ventilation.ToString(), "set-level"));
        database.AddRange(new EquipmentData.Device(ventilation, "ventilation", "Fixture ventilation", "simulation"),
            new EquipmentData.Device(lighting, "lighting", "Fixture lighting", "simulation"));
        database.AddRange(new EquipmentData.Point(source, lighting, "Source", true, false),
            new EquipmentData.Point(first, ventilation, "First", true, false),
            new EquipmentData.Point(second, lighting, "Second", true, false));
        database.AddRange(new EquipmentData.PointBinding(source, "source"), new EquipmentData.PointBinding(first, "first"),
            new EquipmentData.PointBinding(second, "second"));
        await database.SaveChangesAsync(token);

        async Task SampleAsync(double value)
        {
            database.Add(new PointSample(source, DateTime.UtcNow, value, "good"));
            await database.SaveChangesAsync(token);
        }

        async Task<List<EquipmentControlAudit>> AuditAsync(int expected)
        {
            while (true)
            {
                List<EquipmentControlAudit> audit = await database.Set<EquipmentControlAudit>().AsNoTracking()
                    .Where(item => item.Actor == ruleId.ToString() && item.Feedback == "confirmed")
                    .OrderBy(item => item.Value).ToListAsync(token);
                if (audit.Count >= expected)
                {
                    return audit;
                }

                await Task.Delay(50, token);
            }
        }

        SimulatedPointDriver driver = new();
        IServiceScopeFactory scopes = provider.GetRequiredService<IServiceScopeFactory>();
        ILoggerFactory logs = provider.GetRequiredService<ILoggerFactory>();
        using EquipmentControlService control = new(scopes, configuration, driver, TimeProvider.System,
            logs.CreateLogger<EquipmentControlService>());
        using EquipmentInterlockWorker worker = new(scopes, control, TimeProvider.System,
            logs.CreateLogger<EquipmentInterlockWorker>());
        EquipmentInterlockSettings settings = new(database, configuration);
        InterlockDefinition definition = new(true, [new(source, "greaterThan", 9), new(source, "lessThan", 20)],
            [new(first, 1), new(second, 2)]);
        await SampleAsync(0);
        Expect((await settings.SaveAsync(ruleId, 0, true, definition, token)).Status == Scada.Server.Modules.OperationStatus.Completed);
        await control.StartAsync(token);
        await worker.StartAsync(token);
        try
        {
            await SampleAsync(11);
            List<EquipmentControlAudit> audit = await AuditAsync(2);
            Expect(audit.Select(item => item.PointId).SequenceEqual([first, second]));
            Expect(audit.All(item => item.Source == "Interlock" && item.Outcome == "written"));
            Expect(await driver.ReadAsync("first", token) == 1 && await driver.ReadAsync("second", token) == 2);
            await Task.Delay(1100, token);
            Expect((await AuditAsync(2)).Count == 2);
            InterlockDefinition edited = definition with { Actions = [new(second, 3)] };
            Expect((await settings.SaveAsync(ruleId, 1, true, edited, token)).Status == Scada.Server.Modules.OperationStatus.Completed);
            Expect((await AuditAsync(3))[^1].Value == 3);
            Expect((await settings.SaveAsync(ruleId, 2, false, edited, token)).Status == Scada.Server.Modules.OperationStatus.Completed);
            await SampleAsync(0);
            await Task.Delay(600, token);
            await SampleAsync(12);
            await Task.Delay(1100, token);
            Expect((await AuditAsync(3)).Count == 3);

            EquipmentControlAudit[] conflict = await Task.WhenAll(
                control.ExecuteAsync(new EquipmentControlRequest(first, 4, "fixture-schedule", EquipmentCommandSource.Schedule), token),
                control.ExecuteAsync(new EquipmentControlRequest(first, 5, operatorName, EquipmentCommandSource.Manual), token),
                control.ExecuteAsync(new EquipmentControlRequest(first, 6, "fixture-rule", EquipmentCommandSource.Interlock), token));
            Expect(conflict.Select(item => item.Source).SequenceEqual(["Schedule", "Manual", "Interlock"]));
            Expect(conflict.Select(item => item.Outcome).SequenceEqual(["superseded", "superseded", "written"]));
            Expect(conflict[0].ExecutedAt is null && conflict[1].ExecutedAt is null && conflict[2].Feedback == "confirmed");
            Expect(await driver.ReadAsync("first", token) == 6);
        }
        finally
        {
            await worker.StopAsync(CancellationToken.None);
            await control.StopAsync(CancellationToken.None);
        }

        Console.WriteLine("PASS: equipment-control / PostgreSQL interlock rules, cross-system writes, feedback and disable");
    }

    private static void Expect(bool condition)
    {
        if (!condition)
        {
            throw new InvalidOperationException("Unexpected equipment interlock decision.");
        }
    }
}
