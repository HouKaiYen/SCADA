namespace Scada.Server.Modules.Equipment;

/// <summary>整批發布或預覽的設備點位內容；點位順序即顯示順序。</summary>
internal sealed record PublishInput(int? Revision, Guid? RunPointId, Guid[][]? CardRows, PointInput[]? Points);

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
    AlarmInput? Alarm = null);

/// <summary>解碼方式：direct（位元位址）、registerBit、registers（數值）、codeMap（代碼對照，代碼取自 states）。</summary>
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
    bool Invert = false);

internal sealed record StateInput(long? Code, string? Text, short? Level = null, string? Icon = null,
    string? IconState = null, bool IsOn = false);

internal sealed record AlarmInput(bool Enabled, string? Condition, decimal? Threshold, string? Text, short? Level,
    bool ArmingSwitch = false);

internal sealed record HistoryInput(int? PeriodSec, double? ChangeBy);
