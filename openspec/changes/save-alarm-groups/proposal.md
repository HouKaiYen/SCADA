# 警報群組保存到伺服器

## Why

工程區「④ 警報」的警報群組目前只存在瀏覽器：換一台電腦看不到，伺服器也不知道成員，因此群組警報不會真的發生。「通用警報群組」（`alarm-management`）與「群組取代成員」（`add-equipment-point-mapping` 決策，2026-12-14）的行為已定案，但沒有任務實作保存與觸發。

## What Changes

- 新增警報群組的資料表與 API，整份讀寫並以修訂號避免互相覆蓋；儲存後立即生效。
- 群組的成員點位不再各自產生警報，任一成員觸發時只產生一則群組警報；離開群組時恢復為單點警報。
- 工程區「④ 警報」、點位總表的群組格子與試播改用伺服器的群組，移除示範群組。

## Capabilities

### New Capabilities

- `alarm-groups`：警報群組的保存、觸發、成員變動與權限。

### Modified Capabilities

（無；`alarm-management` 的「通用警報群組」維持不變，本變更補上實作所需的細節。）

## Impact

- 後端：警報模組新增群組資料表、API；設備點位儲存警報時依群組決定規則。
- 前端：`features/alarms` 的群組讀寫改用 API；點位總表的群組來源改用同一份資料。
- 相依：群組的跳轉目標沿用 `add-alarm-jump-targets`；備份與版本由 `add-config-versions` 涵蓋。
