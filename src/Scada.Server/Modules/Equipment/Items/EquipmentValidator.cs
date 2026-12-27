using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment.AlarmSettings;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Equipment.Items;

/// <summary>檢查設備的名稱、圖示、所屬子系統與頁面，以及警報跳轉目標與攝影機調整。</summary>
internal sealed class EquipmentValidator(ScadaDbContext database, IPointBoardContents boards)
{
    private const int MaxNameLength = 160;
    private const int MaxIconLength = 64;

    public async Task<ValidationFailure> ValidateAsync(string name, string? subsystemId, Guid? pageId,
        string? icon, CancellationToken token)
    {
        List<EquipmentService.Error> errors = [];
        ValidationFailure failure = new() { Details = errors };
        void Reject(string code, string field, string message)
        {
            errors.Add(new EquipmentService.Error(code, field));
            failure.Add(field, message);
        }

        if (name.Length == 0)
        {
            Reject("blank", "name", "設備名稱不可空白");
        }
        else if (name.Length > MaxNameLength)
        {
            Reject("tooLong", "name", $"設備名稱不可超過 {MaxNameLength} 字");
        }
        if (icon is { Length: 0 or > MaxIconLength })
        {
            Reject("invalidIcon", "icon", "設備圖示不正確");
        }

        SiteSubsystem? subsystem = subsystemId is null ? null
            : await database.Set<SiteSubsystem>().AsNoTracking().SingleOrDefaultAsync(item => item.Id == subsystemId, token);
        if (subsystem is null)
        {
            Reject("unknownSubsystem", "subsystemId", "沒有這個子系統，請先在「子系統及頁面」設定");
        }
        else if (!subsystem.Enabled)
        {
            Reject("subsystemDisabled", "subsystemId", "子系統尚未啟用");
        }
        else if (!SiteConfigurationService.UsesPages(subsystem.Id))
        {
            if (pageId is Guid given && given != Guid.Empty)
            {
                Reject("pageNotConfigured", "pageId", "此子系統不使用頁面");
            }
        }
        else if (pageId is null || pageId == Guid.Empty)
        {
            Reject("pageNotConfigured", "pageId", "請選擇設備所在的頁面");
        }
        else if (pageId is not Guid page || !await database.Set<SiteSubsystemPage>()
            .AnyAsync(link => link.SubsystemId == subsystemId && link.PageId == page, token))
        {
            Reject("pageNotConfigured", "pageId", "此頁面不在子系統配置的頁面中");
        }
        return failure;
    }

    public async Task<ValidationFailure> ValidateAlarmAsync(EquipmentItem item, AlarmTarget? target,
        AlarmCameras? cameras, CancellationToken token)
    {
        List<EquipmentService.Error> errors = [];
        ValidationFailure failure = new() { Details = errors };
        void Reject(string code, string field, string message)
        {
            errors.Add(new EquipmentService.Error(code, field));
            failure.Add(field, message);
        }

        if (target is not null)
        {
            Guid[] pointIds = [.. await database.Set<EquipmentPoint>().Where(point => point.EquipmentId == item.Id)
                .Select(point => point.PointId).ToListAsync(token)];
            if (!await AlarmTargetCheck.AllowsAsync(database, boards, item, pointIds, target, token))
            {
                Reject("invalidAlarmTarget", "alarmTarget", AlarmTargetCheck.Message);
            }
        }
        if (cameras is not null && !cameras.IsValid())
        {
            Reject("invalidAlarmCameras", "alarmCameras", "攝影機調整不正確：同一台不可重複加入或排除");
        }
        return failure;
    }
}
