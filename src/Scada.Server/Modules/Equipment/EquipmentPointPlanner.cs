using Scada.Server.Modules.Acquisition.Decoding;

namespace Scada.Server.Modules.Equipment;

/// <summary>設備點位發布前的純規則：由起始位址與解碼設定組出解碼規則，並檢查位址衝突。</summary>
internal static class EquipmentPointPlanner
{
    /// <summary>通訊位址；非 Modbus 位址的 Area、Number 為空。</summary>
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

    private static readonly string[] BitAreas = ["coil", "discreteInput"];
    private static readonly string[] RegisterAreas = ["holdingRegister", "inputRegister"];

    public static Resolution ResolveRule(Address start, DecodeInput decode, IReadOnlyList<StateInput> states,
        AddressFinder find)
    {
        PointDecodingMode? mode = decode.Mode switch
        {
            "direct" => PointDecodingMode.Direct,
            "registerBit" => PointDecodingMode.RegisterBit,
            "registers" => PointDecodingMode.Registers,
            "codeMap" => PointDecodingMode.CodeMap,
            _ => null
        };
        if (mode is not PointDecodingMode resolved)
        {
            return Failed("invalidDecoding", "decode.mode");
        }

        bool bitMode = resolved == PointDecodingMode.Direct;
        if (start.Area is string area && !(bitMode ? BitAreas : RegisterAreas).Contains(area))
        {
            return Failed("addressArea", "addressId");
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

        Dictionary<long, double>? codes = resolved == PointDecodingMode.CodeMap
            ? states.Where(state => state.Code is not null).GroupBy(state => state.Code!.Value)
                .ToDictionary(group => group.Key, group => (double)group.Key)
            : null;
        bool registers = resolved == PointDecodingMode.Registers;
        PointDecodingRule rule = new(resolved, [.. sources],
            Bit: resolved == PointDecodingMode.RegisterBit ? decode.Bit : null,
            Codes: codes,
            Format: format,
            LowWordFirst: registers && decode.LowWordFirst,
            SwapBytes: registers && decode.SwapBytes,
            DecimalPlaces: registers ? decode.DecimalPlaces : 0,
            DecimalPlacesSource: registers ? decode.DecimalPlacesSourceId : null,
            Multiplier: registers ? decode.Multiplier : 1,
            MultiplierSource: registers ? decode.MultiplierSourceId : null,
            Invert: (resolved is PointDecodingMode.Direct or PointDecodingMode.RegisterBit) && decode.Invert);
        return rule.IsValid() ? new Resolution(rule, []) : Failed("invalidDecoding", "decode");
    }

    /// <summary>點位佔用的位址：暫存器位元只佔用該位元；其餘佔用全部數值來源。小數位與放大倍率來源不佔用。</summary>
    public static IEnumerable<(Guid Source, int? Bit)> Occupies(PointDecodingRule rule) =>
        rule.Mode == PointDecodingMode.RegisterBit
            ? rule.Sources.Select(source => (source, rule.Bit))
            : rule.Sources.Select(source => (source, (int?)null));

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

    private static int WordCount(RegisterFormat? format) => format switch
    {
        RegisterFormat.UInt32 or RegisterFormat.Int32 or RegisterFormat.Float32 => 2,
        RegisterFormat.UInt64 or RegisterFormat.Int64 or RegisterFormat.Float64 => 4,
        _ => 1
    };
}
