using Scada.Server.Database;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.DataImport.DeviceImport;

/// <summary>匯入流程中因通訊協定而不同的部分：通訊設備、位址的檢查與建立。</summary>
internal abstract class DeviceImportProtocol
{
    private const int MaxNoteLength = 200;
    private const int MaxAddressBatch = 500;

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

    /// <summary>記下一個點位從起始位址起佔用的位址；備註寫在第一個位址（截到 200 字），其後的位址不寫。</summary>
    public void Occupy(Dictionary<(string Area, int Offset), string> notes, string area, int offset, DecodeInput decode, string note)
    {
        notes[(area, offset)] = note[..Math.Min(note.Length, MaxNoteLength)];
        for (int word = 1; word < Words(decode); word++)
        {
            notes.TryAdd((area, offset + word), "");
        }
    }

    /// <summary>分批新增位址；accept 回傳 false 時不再送下一批，整個方法回傳 false。</summary>
    public async Task<bool> AddInBatchesAsync(Guid deviceId, IEnumerable<KeyValuePair<(string Area, int Offset), string>> notes,
        Func<OperationResult, bool> accept, CancellationToken token)
    {
        foreach ((string Area, int Offset, string Note)[] rows in notes
            .Select(item => (item.Key.Area, item.Key.Offset, item.Value)).Chunk(MaxAddressBatch))
        {
            if (!accept(await AddAsync(deviceId, rows, token)))
            {
                return false;
            }
        }

        return true;
    }
}

/// <summary>依通訊協定取得匯入時要用的作法。</summary>
internal sealed class DeviceImportProtocols(ScadaDbContext database, ModbusConfigurationService modbus, ModbusAddressService addresses,
    BacnetConfigurationService bacnet, BacnetObjectService bacnetObjects)
{
    public ModbusImportProtocol Modbus => new(database, modbus, addresses);

    public DeviceImportProtocol For(bool isBacnet) => isBacnet
        ? new BacnetImportProtocol(database, bacnet, bacnetObjects)
        : Modbus;
}
