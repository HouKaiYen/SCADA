using Scada.Server.Modules.DataImport.DeviceImport;
using Scada.Server.Modules.DataImport.PointTable;

namespace Scada.Server.Modules.DataImport;

internal static class DataImportModule
{
    public static void AddDataImport(this IServiceCollection services)
    {
        services.AddScoped<DeviceImportService>();
        services.AddScoped<ImportStaging>();
        services.AddScoped<DeviceImportProtocols>();
        services.AddScoped<DeviceImports>();
        services.AddScoped<PointTableExportReader>();
        services.AddScoped<PointTableBatchService>();
        services.AddScoped<PointTableAddressService>();
        services.AddScoped<PointTablePublishService>();
        services.AddScoped<PointTableService>();
        services.AddScoped<PointTableImports>();
    }
}
