using Scada.Server.Modules.Equipment.AlarmSettings;
using Scada.Server.Modules.Equipment.Placements;
using System.Text.Json.Serialization;

namespace Scada.Server.Modules.Equipment.PointSettings;

/// <summary>整批發布或預覽的設備點位內容；點位順序即顯示順序。</summary>
internal sealed record PublishInput(int? Revision, Guid? RunPointId, Guid[][]? CardRows, PointInput[]? Points,
    LightingInput? Lighting = null);

/// <summary>照明設備的功能格綁定：開關控制點位、調光與色溫；狀態顯示沿用 RunPointId。null 代表沒有設定，空物件代表每格都空。</summary>
internal sealed record LightingInput(Guid? SwitchPointId, DimmerInput? Dimmer, ColorTempInput? ColorTemp = null);

/// <summary>調光：stepless 為無段（Min、Max），steps 為按鍵（Steps）；PointId 空值表示尚未綁定位址。</summary>
internal sealed record DimmerInput(string? Mode, Guid? PointId, double? Min = null, double? Max = null, DimmerStepInput[]? Steps = null);

internal sealed record DimmerStepInput(string? Name, double? Value);

/// <summary>
/// 色溫：stepless 為無段（寫入值 Min 到 Max 線性對應 KelvinMin 到 KelvinMax），steps 為按鍵（Steps）；PointId 空值表示尚未綁定位址。
/// </summary>
internal sealed record ColorTempInput(string? Mode, Guid? PointId, double? Min = null, double? Max = null,
    double? KelvinMin = null, double? KelvinMax = null, ColorTempStepInput[]? Steps = null);

internal sealed record ColorTempStepInput(string? Name, double? Value, double? Kelvin);

/// <summary>一個設備點位；讀取 API 以相同結構回傳。</summary>
internal sealed record PointInput(
    Guid? Id,
    string? Name,
    Guid? AddressId,
    DecodeInput? Decode,
    string? Icon = null,
    string? OffText = null,
    string? OnText = null,
    string? Unit = null,
    bool Writable = false,
    bool Pulse = false,
    Guid? FeedbackPointId = null,
    int? FeedbackTimeoutMs = null,
    short? CodeRadix = null,
    HistoryInput? History = null,
    StateInput[]? States = null,
    AlarmInput? Alarm = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] AlarmTarget? AlarmTarget = null,
    // 讀取回應帶出另外出現的平面圖頁；發布時忽略，由放置的子資源修改
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] PagePlacement[]? Placements = null);

/// <summary>
/// 解碼方式：direct（位元位址）、registerBit、registers（數值，含 bcd16、bcd32）、codeMap（代碼對照，代碼取自 states）、
/// bitField（暫存器中自 Bit 起 BitCount 個位元，有 states 時為代碼對照）、
/// bitCombo（起始位址與 AdditionalAddressIds 的位元依序合成組合代碼，第一個為最高位，組合取自 states）。
/// InvalidRaw 為原始位元等於此值時不可判定；MultiplierIsPower 表示倍率來源的值是 10 的次方。
/// </summary>
internal sealed record DecodeInput(
    string? Mode,
    int? Bit = null,
    string? Format = null,
    bool LowWordFirst = false,
    bool SwapBytes = false,
    int DecimalPlaces = 0,
    Guid? DecimalPlacesSourceId = null,
    double Multiplier = 1,
    Guid? MultiplierSourceId = null,
    bool Invert = false,
    int? BitCount = null,
    long? InvalidRaw = null,
    bool MultiplierIsPower = false,
    Guid[]? AdditionalAddressIds = null);

internal sealed record StateInput(long? Code, string? Text, short? Level = null, string? Icon = null,
    string? IconState = null, bool IsOn = false);

internal sealed record AlarmInput(bool Enabled, string? Condition, decimal? Threshold, string? Text, short? Level,
    bool ArmingSwitch = false);

internal sealed record HistoryInput(int? PeriodSec, double? ChangeBy);
