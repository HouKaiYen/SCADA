using Scada.Server.Modules.Equipment.PointSettings;

namespace Scada.Server.Modules.Acquisition.DeviceImport;

/// <summary>匯入流程中因通訊協定而不同的部分：通訊設備、位址的檢查與建立。</summary>
internal abstract class DeviceImportProtocol
{
    /// <summary>接在「第 n 個點位的」之後的問題說明。</summary>
    public abstract string InvalidAddress { get; }

    /// <summary>取得既有或建立新的通訊設備（Modbus 為模組）；失敗回傳 null。</summary>
    public abstract Task<Guid?> DeviceAsync(DeviceImportInput input, DeviceImportRun run, CancellationToken token);

    public abstract bool Accepts(ImportPoint point);

    /// <summary>一個點位從起始位址起佔用的位址數。</summary>
    public virtual int Words(DecodeInput decode) => 1;

    public abstract string Format(string area, int offset);

    public abstract Task<OperationResult> AddAsync(Guid deviceId, (string Area, int Offset, string Note)[] rows,
        CancellationToken token);

    /// <summary>通訊設備上全部位址：區段與位移對應的位址識別碼。</summary>
    public abstract Task<Dictionary<(string Area, int Offset), Guid>> AddressesAsync(Guid deviceId,
        CancellationToken token);
}
