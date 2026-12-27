namespace Scada.Server.Modules.Licensing.LicenseFiles;

/// <summary>授權檔：Payload 為 base64 的授權內容，Signature 為發證端的簽章。</summary>
internal sealed record LicenseDocument(string? Payload, string? Signature);

/// <summary>授權內容；ExpiresOn 為最後可用的日期，沒有即為永久。</summary>
internal sealed record LicenseGrant(int Version, string DriveId, int PointLimit, DateTimeOffset IssuedAt, DateOnly? ExpiresOn);
