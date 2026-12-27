using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Decoding;

namespace Scada.Server.Modules.Equipment.PointSettings;

/// <summary>設備點位發布前的純規則：由起始位址與解碼設定組出解碼規則，並檢查位址衝突。</summary>
internal static class EquipmentPointPlanner
{
    /// <summary>通訊位址；Modbus 為區段與位址，BACnet 為物件類型與編號，其他來源的 Area、Number 為空。</summary>
    internal sealed record Address(Guid Id, Guid DeviceId, string? Area, int? Number);
    /// <summary>其他點位對位址的佔用；Bit 為空代表佔用整個位址。</summary>
    internal sealed record Usage(Guid SourceId, int? Bit, Guid PointId, string PointName, Guid? EquipmentId,
        string? EquipmentName);
    internal sealed record Planned(Guid PointId, string Name, PointDecodingRule Rule);
    internal sealed record Problem(Guid? PointId, string Code, string? Field = null, object? Detail = null);
    internal sealed record MissingRegister(string Area, int Address);
    internal sealed record Holder(Guid PointId, string PointName, Guid? EquipmentId, string? EquipmentName);
    internal sealed record Resolution(PointDecodingRule? Rule, IReadOnlyList<Problem> Problems);

    public delegate Address? AddressFinder(Guid deviceId, string area, int number);

    public delegate Address? AddressById(Guid id);

    private static readonly string[] BitAreas = ["coil", "discreteInput"];
    private static readonly string[] RegisterAreas = ["holdingRegister", "inputRegister"];

    /// <summary>Coil、Holding Register 與 BACnet 的輸出、值物件可寫入，其餘只能讀取。</summary>
    public static bool CanWrite(string area) =>
        area is "coil" or "holdingRegister" || BacnetObjects.ByArea(area) is { Writable: true };

    private static bool IsBit(string area) => BitAreas.Contains(area) || BacnetObjects.IsBinary(area);

    /// <summary>BACnet 的解碼方式由物件類型決定：二進位為位元、類比為工程值、多狀態為代碼對照。</summary>
    private static bool Fits(PointDecodingMode mode, string area) => mode switch
    {
        PointDecodingMode.Direct or PointDecodingMode.BitCombo => IsBit(area),
        PointDecodingMode.Analog => BacnetObjects.IsAnalog(area),
        PointDecodingMode.CodeMap => RegisterAreas.Contains(area) || BacnetObjects.IsMultiState(area),
        _ => RegisterAreas.Contains(area)
    };

    public static Resolution ResolveRule(Address start, DecodeInput decode, IReadOnlyList<StateInput> states,
        AddressFinder find, AddressById byId)
    {
        PointDecodingMode? mode = decode.Mode switch
        {
            "direct" => PointDecodingMode.Direct,
            "registerBit" => PointDecodingMode.RegisterBit,
            "registers" => PointDecodingMode.Registers,
            "codeMap" => PointDecodingMode.CodeMap,
            "bitField" => PointDecodingMode.BitField,
            "bitCombo" => PointDecodingMode.BitCombo,
            "analog" => PointDecodingMode.Analog,
            _ => null
        };
        if (mode is not PointDecodingMode resolved)
        {
            return Failed("invalidDecoding", "decode.mode");
        }

        if (start.Area is string area && !Fits(resolved, area))
        {
            return Failed("addressArea", "addressId");
        }

        if (start.Area is string multi && BacnetObjects.IsMultiState(multi) && states.Any(state => state.Code < 1))
        {
            return Failed("multiStateCode", "states");
        }

        RegisterFormat? format = null;
        if (resolved == PointDecodingMode.Registers)
        {
            if (!Enum.TryParse(decode.Format, ignoreCase: true, out RegisterFormat parsed)
                || !Enum.IsDefined(parsed) || int.TryParse(decode.Format, out _))
            {
                return Failed("invalidDecoding", "decode.format");
            }
            format = parsed;
        }

        List<Guid> sources = [start.Id];
        for (int offset = 1; offset < WordCount(format); offset++)
        {
            Address? next = start is { Area: string startArea, Number: int number }
                ? find(start.DeviceId, startArea, number + offset) : null;
            if (next is null)
            {
                MissingRegister missing = new(start.Area ?? "", (start.Number ?? 0) + offset);
                return new Resolution(null, [new Problem(null, "missingRegister", "addressId", missing)]);
            }
            sources.Add(next.Id);
        }

        // 多位元組合的其他位元位址：必須是已建立的位元位址
        Guid[] extra = decode.AdditionalAddressIds ?? [];
        if (resolved != PointDecodingMode.BitCombo && extra.Length > 0)
        {
            return Failed("invalidDecoding", "decode.additionalAddressIds");
        }

        foreach (Guid id in extra)
        {
            Address? other = byId(id);
            if (other is null)
            {
                return Failed("unknownAddress", "decode.additionalAddressIds");
            }

            if (other.Area is string otherArea && !IsBit(otherArea))
            {
                return Failed("addressArea", "decode.additionalAddressIds");
            }

            sources.Add(other.Id);
        }

        bool hasCodes = resolved is PointDecodingMode.CodeMap or PointDecodingMode.BitCombo
            || (resolved == PointDecodingMode.BitField && states.Any(state => state.Code is not null));
        Dictionary<long, double>? codes = hasCodes
            ? states.Where(state => state.Code is not null).GroupBy(state => state.Code!.Value)
                .ToDictionary(group => group.Key, group => (double)group.Key)
            : null;
        bool registers = resolved == PointDecodingMode.Registers;
        PointDecodingRule rule = new(resolved, [.. sources],
            Bit: resolved is PointDecodingMode.RegisterBit or PointDecodingMode.BitField ? decode.Bit : null,
            BitCount: resolved == PointDecodingMode.BitField ? decode.BitCount : null,
            Codes: codes,
            Format: format,
            LowWordFirst: registers && decode.LowWordFirst,
            SwapBytes: registers && decode.SwapBytes,
            DecimalPlaces: registers || resolved == PointDecodingMode.Analog ? decode.DecimalPlaces : 0,
            DecimalPlacesSource: registers ? decode.DecimalPlacesSourceId : null,
            Multiplier: registers ? decode.Multiplier : 1,
            MultiplierSource: registers ? decode.MultiplierSourceId : null,
            Invert: (resolved is PointDecodingMode.Direct or PointDecodingMode.RegisterBit) && decode.Invert,
            InvalidRaw: registers ? decode.InvalidRaw : null,
            MultiplierIsPower: registers && decode.MultiplierIsPower);
        return rule.IsValid() ? new Resolution(rule, []) : Failed("invalidDecoding", "decode");
    }

    /// <summary>點位佔用的位址：暫存器位元只佔用該位元；其餘佔用全部數值來源。小數位與放大倍率來源不佔用。</summary>
    public static IEnumerable<(Guid Source, int? Bit)> Occupies(PointDecodingRule rule) => rule.Mode switch
    {
        PointDecodingMode.RegisterBit => rule.Sources.Select(source => (source, rule.Bit)),
        // 位元欄位佔用範圍內的每個位元，其他點位可使用同一暫存器的其他位元
        PointDecodingMode.BitField => Enumerable.Range(rule.Bit!.Value, rule.BitCount!.Value)
            .Select(bit => (rule.Sources[0], (int?)bit)),
        _ => rule.Sources.Select(source => (source, (int?)null))
    };

    public static List<Problem> FindConflicts(IReadOnlyList<Planned> planned, IReadOnlyList<Usage> others)
    {
        List<Problem> problems = [];
        List<Usage> taken = [.. others];
        foreach (Planned point in planned)
        {
            Usage? clash = null;
            foreach ((Guid source, int? bit) in Occupies(point.Rule))
            {
                clash ??= taken.FirstOrDefault(usage => usage.SourceId == source
                    && (usage.Bit is null || bit is null || usage.Bit == bit));
            }
            if (clash is not null)
            {
                problems.Add(new Problem(point.PointId, "conflict", "addressId",
                    new Holder(clash.PointId, clash.PointName, clash.EquipmentId, clash.EquipmentName)));
                continue;
            }
            taken.AddRange(Occupies(point.Rule).Select(item =>
                new Usage(item.Source, item.Bit, point.PointId, point.Name, null, null)));
        }
        return problems;
    }

    private static Resolution Failed(string code, string field) => new(null, [new Problem(null, code, field)]);

    internal static int WordCount(RegisterFormat? format) => format switch
    {
        RegisterFormat.UInt32 or RegisterFormat.Int32 or RegisterFormat.Float32 or RegisterFormat.Bcd32 => 2,
        RegisterFormat.UInt64 or RegisterFormat.Int64 or RegisterFormat.Float64 => 4,
        _ => 1
    };
}
