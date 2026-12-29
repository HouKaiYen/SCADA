using Scada.Server.Modules.Communication;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Communication.Modbus;

namespace Scada.Server.Modules.DataImport.CommunicationModuleTemplates;

internal static class CommunicationModuleTemplateRules
{
    public static ValidationFailure Validate(Guid id, CommunicationModuleTemplateInput input)
    {
        ValidationFailure failure = new();
        if (id == Guid.Empty || input.Revision < 0)
        {
            failure.Add("revision", "設定檔識別碼或修訂號不正確");
        }
        if (input.Name?.Trim().Length is not (> 0 and <= 100))
        {
            failure.Add("name", "名稱須為 1–100 字");
        }
        if (input.Protocol == "modbus")
        {
            if (input.RegisterBlock is null or < 1 or > ModbusDevice.MaxRegisterBlock)
            {
                failure.Add("registerBlock", $"暫存器區塊大小須為 1–{ModbusDevice.MaxRegisterBlock}");
            }
            if (input.CoilBlock is null or < 1 or > ModbusDevice.MaxCoilBlock)
            {
                failure.Add("coilBlock", $"線圈區塊大小須為 1–{ModbusDevice.MaxCoilBlock}");
            }
        }
        else if (input.Protocol == "bacnet")
        {
            if (input.RoundPauseMs is null or < 0 or > RoundPause.Longest)
            {
                failure.Add("roundPauseMs", $"每輪間隔須為 0–{RoundPause.Longest} 毫秒");
            }
        }
        else
        {
            failure.Add("protocol", "協定須為 Modbus 或 BACnet");
        }

        if (input.Addresses is null)
        {
            failure.Add("addresses", "缺少通訊位址清單");
            return failure;
        }

        bool bacnet = input.Protocol == "bacnet";
        HashSet<(string, int)> seen = [];
        for (int index = 0; index < input.Addresses.Length; index++)
        {
            CommunicationModuleTemplateAddress address = input.Addresses[index];
            if (address is not { Area: string area, Note: { Length: <= 200 } }
                || !(bacnet ? BacnetObjects.ByArea(area) is not null : ModbusReference.Areas.Contains(area))
                || address.Offset < 0 || address.Offset > (bacnet ? BacnetObjects.MaxInstance : 65535))
            {
                failure.Add($"addresses[{index}]", "通訊位址或備註格式不正確");
            }
            else if (!seen.Add((area, address.Offset)))
            {
                failure.Add($"addresses[{index}]", "通訊位址重複");
            }
        }
        return failure;
    }
}
