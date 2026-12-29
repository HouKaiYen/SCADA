namespace Scada.Server.Modules.DataImport.CommunicationModuleTemplates;

internal sealed record CommunicationModuleTemplateInput(int Revision, string? Name, string? Protocol,
    int? RegisterBlock, int? CoilBlock, int? RoundPauseMs, CommunicationModuleTemplateAddress[]? Addresses);

internal sealed record CommunicationModuleTemplateAddress(string Area, int Offset, string Note);

internal sealed record CommunicationModuleTemplateView(Guid Id, int Revision, string Name, string Protocol,
    int? RegisterBlock, int? CoilBlock, int? RoundPauseMs, CommunicationModuleTemplateAddress[] Addresses);
