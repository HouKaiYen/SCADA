using Scada.Server.Modules.Acquisition.Sampling;
using System.Buffers.Binary;

namespace Scada.Server.Modules.Acquisition.Decoding;

internal readonly record struct DecodedReading(double? Value, string Quality);

internal static class PointDecoder
{
    public const string Indeterminate = "indeterminate";

    public static DecodedReading Evaluate(PointDecodingRule rule, IReadOnlyDictionary<Guid, PointSample> samples)
    {
        // 來源的通訊被人為停用：點位也是已停用，不是讀不到
        if (rule.IsValid() && rule.SourceIds().Any(id => samples.TryGetValue(id, out PointSample? source)
            && source.Quality == SamplingWorker.DisabledQuality))
        {
            return new DecodedReading(null, SamplingWorker.DisabledQuality);
        }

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
            PointDecodingMode.Analog => values[0],
            PointDecodingMode.CodeMap => ReadCode(values[0], rule.Codes!),
            PointDecodingMode.BitField => ReadBitField(rule, values[0]),
            PointDecodingMode.BitCombo => ReadCombination(values, rule.Codes!),
            PointDecodingMode.Registers => ReadRegisters(rule, values, samples),
            PointDecodingMode.DiscreteInputs => ReadDiscrete(values, rule.DiscreteValues!),
            _ => null
        };

        return result is double finite && double.IsFinite(finite)
            ? new DecodedReading(finite, "good")
            : new DecodedReading(null, Indeterminate);
    }

    /// <summary>
    /// 多位元組合的來源都讀得到、但組合不在代碼表時回傳組合位元（例如 0110）；
    /// 有定義的組合或來源品質不良時回傳 null。
    /// </summary>
    public static string? UndefinedCombination(PointDecodingRule rule, IReadOnlyDictionary<Guid, PointSample> samples)
    {
        if (rule.Mode != PointDecodingMode.BitCombo || !rule.IsValid())
        {
            return null;
        }

        char[] bits = new char[rule.Sources.Length];
        for (int i = 0; i < bits.Length; i++)
        {
            if (!samples.TryGetValue(rule.Sources[i], out PointSample? source)
                || source.Quality != "good" || source.Value is not (0 or 1))
            {
                return null;
            }

            bits[i] = source.Value == 1 ? '1' : '0';
        }

        string combination = new(bits);
        return rule.Codes!.ContainsKey(Convert.ToInt64(combination, 2)) ? null : combination;
    }

    private static double? ReadCode(double value, Dictionary<long, double> codes)
    {
        if (value is < -9007199254740991 or > 9007199254740991 || Math.Truncate(value) != value)
        {
            return null;
        }

        return codes.TryGetValue((long)value, out double state) ? state : null;
    }

    private static double? ReadBitField(PointDecodingRule rule, double word)
    {
        if (!IsWord(word))
        {
            return null;
        }

        int length = rule.BitCount!.Value;
        long field = ((ushort)word >> rule.Bit!.Value) & ((1L << length) - 1);
        return rule.Codes is null ? field : ReadCode(field, rule.Codes);
    }

    /// <summary>多個位元合成一個組合代碼（第一個來源為最高位）；沒有定義的組合不可判定。</summary>
    private static double? ReadCombination(double[] values, Dictionary<long, double> codes)
    {
        long code = 0;
        foreach (double value in values)
        {
            if (value is not (0 or 1))
            {
                return null;
            }

            code = (code << 1) | (long)value;
        }

        return codes.TryGetValue(code, out double state) ? state : null;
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

        if (rule.InvalidRaw is long invalid && bits == (ulong)invalid)
        {
            return null;
        }

        double number = rule.Format switch
        {
            RegisterFormat.Bcd16 or RegisterFormat.Bcd32 => ReadBcd(bits, values.Length),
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
        if (rule.MultiplierSource is not null && rule.MultiplierIsPower)
        {
            // 來源的值是 10 的次方，例如單位代碼 3 代表 ×1000
            if (multiplier is < -30 or > 30 || Math.Truncate(multiplier) != multiplier)
            {
                return null;
            }

            multiplier = Math.Pow(10, multiplier);
        }

        return number * Math.Pow(10, -decimals) * multiplier;
    }

    /// <summary>BCD：每 4 位元一位十進位數字，任一位數大於 9 時不可判定。</summary>
    private static double ReadBcd(ulong bits, int words)
    {
        double value = 0;
        double scale = 1;
        for (int digit = 0; digit < words * 4; digit++)
        {
            int nibble = (int)((bits >> (4 * digit)) & 0xF);
            if (nibble > 9)
            {
                return double.NaN;
            }

            value += nibble * scale;
            scale *= 10;
        }

        return value;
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
