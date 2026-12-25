namespace Scada.Server.Modules.Licensing;

internal sealed record StoredLicense(bool Singleton, string Payload, string Signature, DateTimeOffset LastPresentAt,
    int MissingSeconds, DateTimeOffset LatestAt);
