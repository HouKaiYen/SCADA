using System.Text.Json;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.DataImport.DeviceTemplates;

/// <summary>
/// 設備設定檔的欄位與範圍檢查，一次列出全部問題。位址重疊與迴路間距由網頁檢查；
/// 建立設備時伺服器仍會檢查展開後的每個位址。
/// </summary>
internal static class DeviceTemplateRules
{
    public const string Modbus = "modbus";
    public const string Bacnet = "bacnet";
    private const int MaxName = 100;
    private const int MaxUnit = 32;
    private const int MaxLoops = 64;
    private const int MaxPoints = 500;
    private const int MaxDecimals = 9;
    private const int MaxSettings = 20_000;
    private const int MaxModbusAddress = 65535;

    private static readonly string[] ModbusAreas = ["coil", "discreteInput", "inputRegister", "holdingRegister"];

    // 只接受名稱，不接受列舉的數字
    private static readonly string[] Formats =
        [.. Enum.GetNames<RegisterFormat>().Select(name => name.ToLowerInvariant())];

    public static ValidationFailure Validate(DeviceTemplateInput input)
    {
        ValidationFailure failure = new();
        void Require(bool valid, string path, string message)
        {
            if (!valid)
            {
                failure.Add(path, message);
            }
        }

        Require(input.Revision >= 0, "revision", "修訂號不正確");
        Require(input.Name?.Trim().Length is > 0 and <= MaxName, "name", $"型號名稱必填且不超過 {MaxName} 字");
        Require(input.Protocol is Modbus or Bacnet, "protocol", "協定須為 modbus 或 bacnet");
        Require(SubsystemCatalog.Ids.Contains(input.SubsystemId), "subsystemId", "沒有這個子系統");
        Require(input.MeterKind is null || MeterCatalog.IsKind(input.MeterKind), "meterKind", "表類型須為電表或水表");
        Require(input.Loops is >= 1 and <= MaxLoops, "loops", $"迴路數須為 1–{MaxLoops}");
        Require(input.LoopStride >= 0, "loopStride", "迴路間距不可為負數");
        Require(input.RegisterBlock is >= 1 and <= ModbusDevice.MaxRegisterBlock, "registerBlock",
            $"暫存器區塊須為 1–{ModbusDevice.MaxRegisterBlock}");
        Require(input.CoilBlock is >= 1 and <= ModbusDevice.MaxCoilBlock, "coilBlock",
            $"線圈區塊須為 1–{ModbusDevice.MaxCoilBlock}");
        Require(input.Points is { Length: > 0 and <= MaxPoints }, "points", $"點位須為 1–{MaxPoints} 個");

        bool bacnet = input.Protocol == Bacnet;
        int maxAddress = bacnet ? BacnetObjects.MaxInstance : MaxModbusAddress;
        string[] items = MeterCatalog.Items(input.MeterKind ?? MeterCatalog.Electric);
        for (int index = 0; index < Math.Min(input.Points?.Length ?? 0, MaxPoints); index++)
        {
            string path = $"points[{index}]";
            string label = $"第 {index + 1} 點";
            if (input.Points![index] is not { } point)
            {
                failure.Add(path, $"{label}格式不正確");
                continue;
            }

            Require(point.Name?.Trim().Length is > 0 and <= MaxName, $"{path}.name", $"{label}名稱必填且不超過 {MaxName} 字");
            Require(bacnet ? BacnetObjects.ByArea(point.Area) is not null : ModbusAreas.Contains(point.Area), $"{path}.area",
                $"{label}的區段或物件類型不正確");
            Require(point.Address >= 0 && point.Address <= maxAddress, $"{path}.address", $"{label}的位址須為 0–{maxAddress}");
            Require(point.Format is null || Formats.Contains(point.Format), $"{path}.format", $"{label}的資料型別不正確");
            Require(point.Decimals is null or (>= 0 and <= MaxDecimals), $"{path}.decimals", $"{label}的小數位須為 0–{MaxDecimals}");
            Require((point.Unit?.Length ?? 0) <= MaxUnit, $"{path}.unit", $"{label}的單位不可超過 {MaxUnit} 字");
            Require(point.MeterItem is null || items.Contains(point.MeterItem), $"{path}.meterItem", $"{label}的量測項目不正確");
            Require(point.Settings is not { } settings || IsSettings(settings), $"{path}.settings", $"{label}的其他設定不正確或內容過長");
        }

        return failure;
    }

    private static bool IsSettings(JsonElement value) =>
        value.ValueKind == JsonValueKind.Object && value.GetRawText().Length <= MaxSettings;
}
