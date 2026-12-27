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
        services.AddScoped<PointTableBatchService>();
        services.AddScoped<PointTableService>();
    }
}
