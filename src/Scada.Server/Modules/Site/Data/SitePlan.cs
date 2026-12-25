namespace Scada.Server.Modules.Site;

internal sealed record SitePlan(
    Guid Id, string Name, string MediaType, int Width, int Height, byte[] Content, DateTimeOffset CreatedAt);
