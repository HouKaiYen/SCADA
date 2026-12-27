using System.Buffers.Binary;
using Scada.Server.Modules.Acquisition.Decoding;

namespace Scada.Server.Modules.EquipmentControl.ValueEncoding;

/// <summary>控制寫入的方式：寫一個 Coil、依位址順序寫一或多個暫存器，或只改暫存器中的部分位元。</summary>
internal enum ControlWriteKind { Coil, Registers, MaskedRegister }

/// <summary>
/// 一次控制要寫入的內容。Words 為各來源位址依序要寫入的值（Coil 為 0 或 1）；
/// MaskedRegister 只改 Mask 內的位元，其餘位元保留目前的值（讀取後修改再寫入）。
/// </summary>
internal sealed record ControlPlan(ControlWriteKind Kind, ushort[] Words, ushort Mask = 0)
{
    public bool Equals(ControlPlan? other) =>
        other is not null && Kind == other.Kind && Mask == other.Mask && Words.AsSpan().SequenceEqual(other.Words);

    public override int GetHashCode() => HashCode.Combine(Kind, Mask, Words.Length);
}

/// <summary>把要控制的邏輯值（工程值或代碼）換成實際寫入的內容，是 <see cref="PointDecoder"/> 解碼的反向。</summary>
internal static class ControlEncoder
{
    /// <summary>值是否符合解碼規則可寫入的內容；暫存器數值的範圍取決於換算來源的讀值，於執行時檢查。</summary>
    public static bool Accepts(PointDecodingRule rule, double value) => rule.Mode switch
    {
        PointDecodingMode.Registers => double.IsFinite(value),
        // BACnet 類比物件直接寫工程值（REAL）
        PointDecodingMode.Analog => float.IsFinite((float)value),
        _ => Encode(rule, value, new Dictionary<Guid, double>()) is not null
    };

    /// <summary>
    /// 回傳寫入內容；值不合法、超出型別範圍、不在代碼對照內、換算來源沒有讀值或模式不可寫入時為 null。
    /// scales 為小數位與倍率來源位址目前的讀值。
    /// </summary>
    public static ControlPlan? Encode(PointDecodingRule rule, double value, IReadOnlyDictionary<Guid, double> scales)
    {
        if (!double.IsFinite(value) || !rule.IsValid())
        {
            return null;
        }

        return rule.Mode switch
        {
            PointDecodingMode.Direct => Level(value) is int level
                ? new ControlPlan(ControlWriteKind.Coil, [(ushort)(rule.Invert ? 1 - level : level)])
                : null,
            PointDecodingMode.RegisterBit => EncodeBit(rule, value),
            PointDecodingMode.BitField => EncodeField(rule, value),
            PointDecodingMode.CodeMap => EncodeCode(rule, value),
            PointDecodingMode.Registers => EncodeNumber(rule, value, scales),
            _ => null
        };
    }

    private static int? Level(double value) => value is 0 or 1 ? (int)value : null;

    private static ControlPlan? EncodeBit(PointDecodingRule rule, double value)
    {
        if (Level(value) is not int level)
        {
            return null;
        }

        ushort mask = (ushort)(1 << rule.Bit!.Value);
        return new ControlPlan(ControlWriteKind.MaskedRegister, [(ushort)((rule.Invert ? 1 - level : level) == 1 ? mask : 0)], mask);
    }

    private static ControlPlan? EncodeField(PointDecodingRule rule, double value)
    {
        int length = rule.BitCount!.Value;
        if (Math.Truncate(value) != value || value < 0 || value > (1 << length) - 1
            || (rule.Codes is not null && !rule.Codes.ContainsKey((long)value)))
        {
            return null;
        }

        ushort mask = (ushort)(((1 << length) - 1) << rule.Bit!.Value);
        return new ControlPlan(ControlWriteKind.MaskedRegister, [(ushort)((int)value << rule.Bit.Value)], mask);
    }

    private static ControlPlan? EncodeCode(PointDecodingRule rule, double value) =>
        Math.Truncate(value) == value && value is >= 0 and <= ushort.MaxValue && rule.Codes!.ContainsKey((long)value)
            ? new ControlPlan(ControlWriteKind.Registers, [(ushort)value])
            : null;

    private static ControlPlan? EncodeNumber(PointDecodingRule rule, double value, IReadOnlyDictionary<Guid, double> scales)
    {
        double decimals = rule.DecimalPlacesSource is Guid decimalSource
            ? scales.GetValueOrDefault(decimalSource, double.NaN) : rule.DecimalPlaces;
        double multiplier = rule.MultiplierSource is Guid multiplierSource
            ? scales.GetValueOrDefault(multiplierSource, double.NaN) : rule.Multiplier;
        if (rule.MultiplierSource is not null && rule.MultiplierIsPower)
        {
            multiplier = double.IsFinite(multiplier) && Math.Truncate(multiplier) == multiplier && Math.Abs(multiplier) <= 30
                ? Math.Pow(10, multiplier) : double.NaN;
        }

        if (!double.IsFinite(decimals) || decimals is < -15 or > 15 || Math.Truncate(decimals) != decimals
            || !double.IsFinite(multiplier) || multiplier == 0)
        {
            return null;
        }

        // 解碼是 原始值 × 10^(−小數位) × 倍率，這裡反過來求原始值。
        double raw = value * Math.Pow(10, decimals) / multiplier;
        int words = rule.Sources.Length;
        if (RawBits(rule.Format!.Value, raw, words) is not ulong bits
            || (rule.InvalidRaw is long invalid && bits == (ulong)invalid))
        {
            return null;
        }

        ushort[] result = new ushort[words];
        for (int index = 0; index < words; index++)
        {
            ushort chunk = (ushort)(bits >> (16 * (words - 1 - index)));
            result[rule.LowWordFirst ? words - 1 - index : index] = rule.SwapBytes
                ? BinaryPrimitives.ReverseEndianness(chunk) : chunk;
        }

        return new ControlPlan(ControlWriteKind.Registers, result);
    }

    /// <summary>原始值在資料型別中的位元表示；超出範圍或無法表示時為 null。</summary>
    private static ulong? RawBits(RegisterFormat format, double raw, int words)
    {
        if (!double.IsFinite(raw))
        {
            return null;
        }

        switch (format)
        {
            case RegisterFormat.Float32:
                float single = (float)raw;
                return float.IsFinite(single) ? (uint)BitConverter.SingleToInt32Bits(single) : null;
            case RegisterFormat.Float64:
                return (ulong)BitConverter.DoubleToInt64Bits(raw);
            case RegisterFormat.Bcd16:
            case RegisterFormat.Bcd32:
                return Bcd(Math.Round(raw, MidpointRounding.AwayFromZero), words);
        }

        double rounded = Math.Round(raw, MidpointRounding.AwayFromZero);
        return format switch
        {
            RegisterFormat.UInt16 => rounded is >= 0 and <= ushort.MaxValue ? (ulong)rounded : null,
            RegisterFormat.Int16 => rounded is >= short.MinValue and <= short.MaxValue ? (ushort)(short)rounded : null,
            RegisterFormat.UInt32 => rounded is >= 0 and <= uint.MaxValue ? (ulong)rounded : null,
            RegisterFormat.Int32 => rounded is >= int.MinValue and <= int.MaxValue ? (uint)(int)rounded : null,
            RegisterFormat.UInt64 => rounded is >= 0 and < 18446744073709551616.0 ? (ulong)rounded : null,
            RegisterFormat.Int64 => rounded is >= -9223372036854775808.0 and < 9223372036854775808.0
                ? unchecked((ulong)(long)rounded) : null,
            _ => null
        };
    }

    /// <summary>BCD：每 4 位元一位十進位數字，不可為負且位數不可超過暫存器容量。</summary>
    private static ulong? Bcd(double value, int words)
    {
        if (value < 0 || value >= Math.Pow(10, words * 4))
        {
            return null;
        }

        ulong remaining = (ulong)value;
        ulong bits = 0;
        for (int digit = 0; remaining > 0; digit++, remaining /= 10)
        {
            bits |= (remaining % 10) << (4 * digit);
        }

        return bits;
    }
}
