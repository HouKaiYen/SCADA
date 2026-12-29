using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.DataImport.DeviceImport;

/// <summary>
/// 一台設備匯入內容的暫時識別碼換成正式識別碼：點位一律重新編號，位址以區段與位移對應。
/// 對應不到的識別碼照原樣送出，由點位發布拒絕，不會指到其他設備的點位。
/// </summary>
internal sealed class ImportReferences(ImportPoint[] points, Dictionary<(string Area, int Offset), Guid> addresses)
{
    private readonly Dictionary<Guid, Guid> _points = points.Select(point => point.Settings!.Id).OfType<Guid>().Distinct()
        .ToDictionary(id => id, _ => Guid.NewGuid());

    public Guid? PointId(Guid? id) => id is Guid known && _points.TryGetValue(known, out Guid created) ? created : id;

    public PointInput Resolve(ImportPoint point)
    {
        Dictionary<Guid, Guid> related = [];
        foreach (ImportAddress item in point.Related ?? [])
        {
            related[item.Id] = addresses[(item.Area!, item.Offset)];
        }

        Guid Address(Guid id) => related.GetValueOrDefault(id, id);
        PointInput settings = point.Settings!;
        DecodeInput decode = settings.Decode!;
        return settings with
        {
            Id = PointId(settings.Id) ?? Guid.NewGuid(),
            AddressId = addresses[(point.Area!, point.Offset)],
            FeedbackPointId = PointId(settings.FeedbackPointId),
            Decode = decode with
            {
                DecimalPlacesSourceId = decode.DecimalPlacesSourceId is Guid decimals ? Address(decimals) : null,
                MultiplierSourceId = decode.MultiplierSourceId is Guid multiplier ? Address(multiplier) : null,
                AdditionalAddressIds = decode.AdditionalAddressIds?.Select(Address).ToArray()
            }
        };
    }
}
