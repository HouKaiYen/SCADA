using System.Globalization;
using Microsoft.Extensions.Configuration;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.OperationLog;
using Scada.Server.Tests.Database;

namespace Scada.Server.Tests.EquipmentControl;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。控制紀錄與受稽核操作組成的操作紀錄文字。</summary>
public sealed class OperationLogTextPostgresTests
{
    private static readonly Guid Removed = Guid.Parse("11111111-2222-3333-4444-555555555555");

    [SkippableFact]
    public async Task RecordsDescribeControlsAndAuditedOperations()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        await using ScadaDbContext database = temporary.Open();
        DateTimeOffset start = new(2026, 7, 1, 0, 0, 0, TimeSpan.Zero);
        int minute = 0;
        EquipmentControlAudit Command(string kind, string source, string outcome, string? reason = null) =>
            new(Guid.NewGuid(), Removed, "engineer", source, 1, start.AddMinutes(minute++))
            {
                TargetKind = kind,
                Outcome = outcome,
                Reason = reason,
                SourceName = source == "Manual" ? "engineer" : "來源名稱",
                Detail = "內部說明"
            };
        AuditEvent Event(string operation, string? target, int status = 200, string? name = null) =>
            new(Guid.NewGuid(), start.AddMinutes(minute++), "engineer", operation, target, status) { TargetName = name };
        database.AddRange(
            Command("control", "Manual", "written"),
            Command("control", "Schedule", "skipped", ControlReasons.Missed),
            Command("arming", "LoadShedding", "rejected", ControlReasons.Forbidden),
            Command("button", "Interlock", "written"),
            Command("group", "Manual", "written", ControlReasons.TimedOut),
            Command("rule", "Interlock", "written"),
            Command("rule", "Interlock", "skipped", ControlReasons.Paused),
            Event("control.interlock-pause-all", null),
            Event("alarm.acknowledge-all", null),
            Event("alarm.acknowledge-all", "lighting"),
            Event("alarm.acknowledge", Removed.ToString(), 409),
            Event("schedule.delete", Removed.ToString(), 204, "夜間照明"),
            Event("control.interlock-delete", Removed.ToString(), 204));
        await database.SaveChangesAsync();

        OperationLogReader log = new(database, new InterlockTargetReader(database, new ConfigurationBuilder().Build()),
            new ConfigurationBuilder().Build());
        async Task<string> ListAsync(IReadOnlySet<Guid>? named) => string.Join('\n',
            (await log.ListAsync(new(null, null, null, null, null, null, null), null, 50, null, named, default)).Items
            .Select(item => string.Join('|', item.Source, item.Actor, item.Target, item.Action,
                item.Value?.ToString(CultureInfo.InvariantCulture), item.ValueText, item.Result, item.Reason, item.Detail,
                item.SubsystemId)));

        Assert.Equal(
        [
            "manual|engineer|連動 已刪除（11111111）|control.interlock-delete|||success|||",
            "manual|engineer|排程「夜間照明（已刪除）」|schedule.delete|||success|||",
            "manual|engineer|警報 11111111|alarm.acknowledge|||failed|||",
            "manual|engineer|照明警報|alarm.acknowledge-all|||success|||lighting",
            "manual|engineer|全部警報|alarm.acknowledge-all|||success|||",
            "manual|engineer|連動總開關|control.interlock-pause-all|||success|||",
            "rule|來源名稱|來源名稱|rule|||skipped|paused|內部說明|",
            "rule|來源名稱|來源名稱|log|||success||內部說明|",
            "manual|engineer|群組－已刪除（11111111）|control|1|套用|timeout|timedOut|內部說明|",
            "rule|來源名稱|虛擬按鍵－已刪除（11111111）|control|1|按下|success||內部說明|",
            "loadShedding|來源名稱|已刪除（11111111）|arming|1|警報開啟|failed|forbidden||",
            "schedule|來源名稱|已刪除（11111111）|control|1||missed|missed||",
            "manual|engineer|已刪除（11111111）|control|1||success|||"
        ], (await ListAsync(null)).Split('\n'));
        // 訪客只看控制紀錄，不含連動名稱、內部說明與排程名稱
        Assert.Equal(
        [
            "manual|engineer|群組－已刪除（11111111）|control|1|套用|timeout|timedOut||",
            "rule|連動|虛擬按鍵－已刪除（11111111）|control|1|按下|success|||",
            "loadShedding|需量卸載|已刪除（11111111）|arming|1|警報開啟|failed|forbidden||",
            "schedule|排程|已刪除（11111111）|control|1||missed|missed||",
            "manual|engineer|已刪除（11111111）|control|1||success|||"
        ], (await ListAsync(new HashSet<Guid>())).Split('\n'));
    }
}
