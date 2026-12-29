namespace Scada.Server.Modules.DataImport;

internal sealed class CommunicationModuleTemplate
{
    public required Guid Id { get; init; }
    public int Revision { get; set; }
    public required string Name { get; set; }
    public required string Protocol { get; set; }
    public int? RegisterBlock { get; set; }
    public int? CoilBlock { get; set; }
    public int? RoundPauseMs { get; set; }
    public string Addresses { get; set; } = "[]";
}
