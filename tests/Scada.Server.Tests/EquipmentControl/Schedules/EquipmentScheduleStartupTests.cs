using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Tests.Licensing;

namespace Scada.Server.Tests.EquipmentControl.Schedules;

public sealed class EquipmentScheduleStartupTests
{
    private sealed class Warnings : ILogger<EquipmentScheduleWorker>
    {
        public List<string> Messages { get; } = [];
        public TaskCompletionSource Logged { get; } = new();
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter)
        {
            if (logLevel == LogLevel.Warning)
            {
                Messages.Add(formatter(state, exception));
                Logged.TrySetResult();
            }
        }
    }

    [Fact]
    public async Task LeftoverConfiguredSchedulesAreReportedAtStartup()
    {
        IConfiguration configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["EquipmentControl:Schedules:night:Enabled"] = "true"
        }).Build();
        await using ServiceProvider provider = new ServiceCollection().BuildServiceProvider();
        Warnings logger = new();
        using EquipmentScheduleWorker worker = new(provider.GetRequiredService<IServiceScopeFactory>(), configuration,
            null!, null!, TimeProvider.System, new TestRunPermit(), logger);

        await worker.StartAsync(CancellationToken.None);
        await logger.Logged.Task.WaitAsync(TimeSpan.FromSeconds(5));
        await worker.StopAsync(CancellationToken.None);

        Assert.Contains("EquipmentControl:Schedules", Assert.Single(logger.Messages));
    }
}
