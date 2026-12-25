using System.Text.Json.Serialization;

namespace Scada.Server.Modules.Acquisition.Decoding;

[JsonConverter(typeof(JsonStringEnumConverter<PointDecodingMode>))]
internal enum PointDecodingMode { RegisterBit, CodeMap, Registers, DiscreteInputs, Direct, BitField, BitCombo, Analog }

[JsonConverter(typeof(JsonStringEnumConverter<RegisterFormat>))]
internal enum RegisterFormat { UInt16, Int16, UInt32, Int32, Float32, UInt64, Int64, Float64, Bcd16, Bcd32 }

internal sealed record PointDecodingRule(
    PointDecodingMode Mode,
    Guid[] Sources,
    int? Bit = null,
    Dictionary<long, double>? Codes = null,
    RegisterFormat? Format = null,
    bool LowWordFirst = false,
    bool SwapBytes = false,
    int DecimalPlaces = 0,
    Guid? DecimalPlacesSource = null,
    double Multiplier = 1,
    Guid? MultiplierSource = null,
    double[]? DiscreteValues = null,
    bool Invert = false,
    int? BitCount = null,
    long? InvalidRaw = null,
    bool MultiplierIsPower = false)
{
    public IEnumerable<Guid> SourceIds()
    {
        foreach (Guid source in Sources) yield return source;
        if (DecimalPlacesSource is Guid decimalSource) yield return decimalSource;
        if (MultiplierSource is Guid multiplierSource) yield return multiplierSource;
    }

    /// <summary>解出的是連續的量測值；否則為狀態（位元、代碼對照、位元組合）。</summary>
    public bool IsNumeric() => Mode is PointDecodingMode.Registers or PointDecodingMode.Analog
        || (Mode == PointDecodingMode.BitField && Codes is not { Count: > 0 });

    public bool IsValid()
    {
        if (Sources is null || Sources.Length is < 1 or > 128 || Sources.Contains(Guid.Empty)
            || Sources.Distinct().Count() != Sources.Length
            || DecimalPlacesSource == Guid.Empty || MultiplierSource == Guid.Empty
            || DecimalPlaces is < -15 or > 15 || !double.IsFinite(Multiplier))
        {
            return false;
        }

        if (Mode != PointDecodingMode.Registers
            && (LowWordFirst || SwapBytes || (DecimalPlaces != 0 && Mode != PointDecodingMode.Analog) || DecimalPlacesSource is not null
                || Multiplier != 1 || MultiplierSource is not null || MultiplierIsPower || InvalidRaw is not null))
        {
            return false;
        }

        if ((Mode is not (PointDecodingMode.RegisterBit or PointDecodingMode.BitField) && Bit is not null)
            || (Mode != PointDecodingMode.BitField && BitCount is not null)
            || (Mode is not (PointDecodingMode.CodeMap or PointDecodingMode.BitField or PointDecodingMode.BitCombo)
                && Codes is not null)
            || (Mode != PointDecodingMode.Registers && Format is not null)
            || (Mode != PointDecodingMode.DiscreteInputs && DiscreteValues is not null)
            || (Invert && Mode is not (PointDecodingMode.RegisterBit or PointDecodingMode.Direct)))
        {
            return false;
        }

        return Mode switch
        {
            PointDecodingMode.RegisterBit => Sources.Length == 1 && Bit is >= 0 and < 16,
            PointDecodingMode.Direct => Sources.Length == 1,
            // 設備回傳的就是工程值，小數位只用於顯示
            PointDecodingMode.Analog => Sources.Length == 1 && DecimalPlaces is >= 0 and <= 6,
            PointDecodingMode.CodeMap => Sources.Length == 1 && ValidCodes(Codes),
            PointDecodingMode.BitField => Sources.Length == 1 && Bit is >= 0 and < 16 && BitCount is >= 1
                && Bit + BitCount <= 16 && (Codes is null || ValidCodes(Codes)),
            PointDecodingMode.BitCombo => Sources.Length is >= 2 and <= 8 && ValidCodes(Codes),
            PointDecodingMode.Registers => Sources.Length == WordCount(Format)
                && (!MultiplierIsPower || MultiplierSource is not null) && InvalidRaw is null or >= 0,
            PointDecodingMode.DiscreteInputs => DiscreteValues?.Length == Sources.Length
                && DiscreteValues.All(double.IsFinite),
            _ => false
        };
    }

    private static bool ValidCodes(Dictionary<long, double>? codes) =>
        codes is { Count: > 0 and <= 1024 }
        && codes.All(entry => entry.Key is >= -9007199254740991 and <= 9007199254740991 && double.IsFinite(entry.Value));

    private static int WordCount(RegisterFormat? format) => format switch
    {
        RegisterFormat.UInt16 or RegisterFormat.Int16 or RegisterFormat.Bcd16 => 1,
        RegisterFormat.UInt32 or RegisterFormat.Int32 or RegisterFormat.Float32 or RegisterFormat.Bcd32 => 2,
        RegisterFormat.UInt64 or RegisterFormat.Int64 or RegisterFormat.Float64 => 4,
        _ => 0
    };
}
