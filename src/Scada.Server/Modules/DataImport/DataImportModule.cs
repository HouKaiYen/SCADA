using Scada.Server.Modules.Audit;
using Scada.Server.Modules.DataImport.CommunicationModuleTemplates;
using Scada.Server.Modules.DataImport.DeviceImport;
using Scada.Server.Modules.DataImport.DeviceTemplates;
using Scada.Server.Modules.DataImport.PointTable;

namespace Scada.Server.Modules.DataImport;

internal static class DataImportModule
{
    public static void AddDataImport(this IServiceCollection services)
    {
        services.AddScoped<DeviceImportService>();
        services.AddScoped<ImportStaging>();
        services.AddScoped<DeviceImportProtocols>();
        services.AddScoped<DeviceTemplateService>();
        services.AddScoped<CommunicationModuleTemplateService>();
        services.AddScoped<IAuditTargetNameSource, DeviceTemplateAuditTargetNames>();
        services.AddScoped<PointTableBatchService>();
        services.AddScoped<PointTableService>();
    }
}
