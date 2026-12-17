using System.Text.Json.Serialization;

namespace Scada.Server.Modules.Acquisition.Decoding;

[JsonConverter(typeof(JsonStringEnumConverter<PointDecodingMode>))]
internal enum PointDecodingMode { RegisterBit, CodeMap, Registers, DiscreteInputs, Direct }

[JsonConverter(typeof(JsonStringEnumConverter<RegisterFormat>))]
internal enum RegisterFormat { UInt16, Int16, UInt32, Int32, Float32, UInt64, Int64, Float64 }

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
    bool Invert = false)
{
    public IEnumerable<Guid> SourceIds()
    {
        foreach (Guid source in Sources) yield return source;
        if (DecimalPlacesSource is Guid decimalSource) yield return decimalSource;
        if (MultiplierSource is Guid multiplierSource) yield return multiplierSource;
    }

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
            && (LowWordFirst || SwapBytes || DecimalPlaces != 0 || DecimalPlacesSource is not null
                || Multiplier != 1 || MultiplierSource is not null))
        {
            return false;
        }

        if ((Mode != PointDecodingMode.RegisterBit && Bit is not null)
            || (Mode != PointDecodingMode.CodeMap && Codes is not null)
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
            PointDecodingMode.CodeMap => Sources.Length == 1 && Codes is { Count: > 0 and <= 1024 }
                && Codes.All(entry => entry.Key is >= -9007199254740991 and <= 9007199254740991
                    && double.IsFinite(entry.Value)),
            PointDecodingMode.Registers => Sources.Length == WordCount(Format),
            PointDecodingMode.DiscreteInputs => DiscreteValues?.Length == Sources.Length
                && DiscreteValues.All(double.IsFinite),
            _ => false
        };
    }

    private static int WordCount(RegisterFormat? format) => format switch
    {
        RegisterFormat.UInt16 or RegisterFormat.Int16 => 1,
        RegisterFormat.UInt32 or RegisterFormat.Int32 or RegisterFormat.Float32 => 2,
        RegisterFormat.UInt64 or RegisterFormat.Int64 or RegisterFormat.Float64 => 4,
        _ => 0
    };
}
