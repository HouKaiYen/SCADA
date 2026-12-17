using System.Buffers.Binary;

namespace Scada.Server.Modules.Acquisition.Decoding;

internal readonly record struct DecodedReading(double? Value, string Quality);

internal static class PointDecoder
{
    public const string Indeterminate = "indeterminate";

    public static DecodedReading Evaluate(PointDecodingRule rule, IReadOnlyDictionary<Guid, PointSample> samples)
    {
        if (!rule.IsValid() || rule.SourceIds().Any(id => !samples.TryGetValue(id, out PointSample? source)
            || source.Quality != "good" || source.Value is not double value || !double.IsFinite(value)))
        {
            return new DecodedReading(null, Indeterminate);
        }

        double[] values = rule.Sources.Select(id => samples[id].Value!.Value).ToArray();
        double? result = rule.Mode switch
        {
            PointDecodingMode.RegisterBit => IsWord(values[0]) ? Level(((ushort)values[0] >> rule.Bit!.Value) & 1, rule.Invert) : null,
            PointDecodingMode.Direct => values[0] is 0 or 1 ? Level((int)values[0], rule.Invert) : null,
            PointDecodingMode.CodeMap => ReadCode(values[0], rule.Codes!),
            PointDecodingMode.Registers => ReadRegisters(rule, values, samples),
            PointDecodingMode.DiscreteInputs => ReadDiscrete(values, rule.DiscreteValues!),
            _ => null
        };

        return result is double finite && double.IsFinite(finite)
            ? new DecodedReading(finite, "good")
            : new DecodedReading(null, Indeterminate);
    }

    private static double? ReadCode(double value, Dictionary<long, double> codes)
    {
        if (value is < -9007199254740991 or > 9007199254740991 || Math.Truncate(value) != value)
        {
            return null;
        }

        return codes.TryGetValue((long)value, out double state) ? state : null;
    }

    private static double? ReadRegisters(PointDecodingRule rule, double[] values, IReadOnlyDictionary<Guid, PointSample> samples)
    {
        double decimals = rule.DecimalPlacesSource is Guid decimalSource
            ? samples[decimalSource].Value!.Value : rule.DecimalPlaces;
        if (decimals is < -15 or > 15 || Math.Truncate(decimals) != decimals || !values.All(IsWord))
        {
            return null;
        }

        ulong bits = 0;
        for (int i = 0; i < values.Length; i++)
        {
            ushort word = (ushort)values[rule.LowWordFirst ? values.Length - 1 - i : i];
            bits = (bits << 16) | (rule.SwapBytes ? BinaryPrimitives.ReverseEndianness(word) : word);
        }

        double number = rule.Format switch
        {
            RegisterFormat.UInt16 or RegisterFormat.UInt32 or RegisterFormat.UInt64 => bits,
            RegisterFormat.Int16 => unchecked((short)bits),
            RegisterFormat.Int32 => unchecked((int)bits),
            RegisterFormat.Int64 => unchecked((long)bits),
            RegisterFormat.Float32 => BitConverter.Int32BitsToSingle(unchecked((int)bits)),
            RegisterFormat.Float64 => BitConverter.Int64BitsToDouble(unchecked((long)bits)),
            _ => double.NaN
        };
        double multiplier = rule.MultiplierSource is Guid multiplierSource
            ? samples[multiplierSource].Value!.Value : rule.Multiplier;
        return number * Math.Pow(10, -decimals) * multiplier;
    }

    private static double? ReadDiscrete(double[] values, double[] mapped)
    {
        int active = Array.IndexOf(values, 1);
        if (active < 0 || Array.LastIndexOf(values, 1) != active || values.Any(value => value is not (0 or 1)))
        {
            return null;
        }

        return mapped[active];
    }

    /// <summary>位元值 0 或 1；訊號反向時互換。</summary>
    private static double Level(int bit, bool invert) => invert ? 1 - bit : bit;

    private static bool IsWord(double value) => value is >= 0 and <= ushort.MaxValue && Math.Truncate(value) == value;
}
