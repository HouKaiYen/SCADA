using Scada.Server.Modules.Acquisition.History;
using Scada.Server.Modules.Acquisition.Sampling;
using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Acquisition.DeviceImport;
using Scada.Server.Modules.Acquisition.Modbus;

namespace Scada.Server.Modules.Acquisition;

internal static class AcquisitionModule
{
    public static void AddAcquisition(this IServiceCollection services)
    {
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<SimulatedPointDriver>();
        services.AddSingleton<ModbusDriver>();
        services.AddSingleton<BacnetDriver>();
        services.AddSingleton<RawReadingCache>();
        services.AddScoped<ModbusReadingsService>();
        services.AddScoped<BacnetReadingsService>();
        services.AddScoped<IModuleReadings>(provider => provider.GetRequiredService<ModbusReadingsService>());
        services.AddScoped<IModuleReadings>(provider => provider.GetRequiredService<BacnetReadingsService>());
        services.AddScoped<PointDecodingService>();
        services.AddSingleton<IPointReader>(provider => provider.GetRequiredService<SimulatedPointDriver>());
        services.AddSingleton<SamplingProgress>();
        services.AddSingleton<CurrentReadings>();
        services.AddSingleton<Status.CommunicationHealth>();
        services.AddSingleton<Alarms.Detection.ISamplingProgress>(provider => provider.GetRequiredService<SamplingProgress>());
        services.AddHostedService<SamplingWorker>();
        services.AddScoped<AcquisitionService>();
        services.AddScoped<RecordedPoints>();
        services.AddScoped<ModbusAddressService>();
        services.AddScoped<ModbusConfigurationService>();
        services.AddScoped<DeviceImportService>();
        services.AddScoped<DeviceImports>();
        services.AddScoped<PointTable.PointTableExportReader>();
        services.AddScoped<PointTable.PointTableBatchService>();
        services.AddScoped<PointTable.PointTableAddressService>();
        services.AddScoped<PointTable.PointTablePublishService>();
        services.AddScoped<PointTable.PointTableService>();
        services.AddScoped<PointTable.PointTableImports>();
        services.AddScoped<Status.CommunicationStatusService>();
        services.AddScoped<IAuditTargetNameSource, ModbusAuditTargetNames>();
        services.AddScoped<BacnetConfigurationService>();
        services.AddScoped<BacnetObjectService>();
        services.AddScoped<IAuditTargetNameSource, BacnetAuditTargetNames>();
    }
}
