## Why

2026-12-24 檢查全部 47 張資料表的關聯，多數正確，但有幾處讓資料庫無法保證資料一致，程式得自行補救：

- 圖控版面只以文字代碼 `{子系統}-{頁面}` 識別，沒有關聯到子系統、頁面與設備。頁面停用後版面殘留，設備刪除後位置仍留在 JSON。
- 排程執行紀錄把排程與點位編號拼成一串文字，刪除排程後殘留。
- 警報事件必須關聯到警報規則，有歷史的規則無法刪除，程式只能永久保留失效規則。
- 連動產生的警報規則記錄了連動規則編號，卻沒有關聯。
- 可靠度設定以通訊裝置為主鍵，畫面與累計卻以設備為單位；運轉與過載點位同時移除時設定直接消失，沒有提示。

圖控版面與可靠度尚無案場資料，現在調整不需要搬移大量資料。

## What Changes

- 圖控版面以子系統與頁面識別並建立關聯；設備標記與單點標記的位置各自成表，隨設備或點位刪除。燈具與總表分區屬於繪圖內容，維持 JSON。
- 子系統取消使用某頁時，該頁版面一併刪除；已有版面時先提示並要求確認。
- **BREAKING**：移除自帶背景圖的舊圖控與 `/api/graphics` 全部路徑（含其備份與 `SubscribePage` 舊訂閱），子系統圖控維持 `/api/subsystem-graphics`。
- 排程執行紀錄拆成排程、點位、種類與時間欄位，隨排程刪除。
- **BREAKING**：移除寫在伺服器設定檔的排程（`EquipmentControl:Schedules`），排程一律由排程頁建立。
- 警報事件保存規則名稱、類別與連結的畫面，規則刪除時事件保留；連動警報規則關聯到連動規則並隨其刪除。
- 可靠度設定改以設備為主鍵，點位移除時保留設定並標示需重新選擇；**BREAKING**：移除以通訊裝置為單位的 `/api/reliability/devices` 路徑。
- 常用的關聯欄位補索引。

## Capabilities

### New Capabilities

- `data-integrity`: 圖控版面、排程紀錄、警報歷史在相關項目移除時的處理。

### Modified Capabilities

- `reliability-analysis`: 點位移除後保留設備的可靠度設定並要求重新選擇（基準規格在 `build-scada-v1`，尚未歸檔，以新增需求表示）。

## Impact

- 後端：`Graphics`、`Site`、`EquipmentControl/Schedules`、`EquipmentControl/Interlocks`、`Alarms`、`Reliability`、`Equipment`、`Realtime` 與資料庫遷移。
- 前端：① 子系統及頁面的取消使用確認；其他畫面操作不變。
- 取代 `add-subsystem-graphics` 決策 2 的識別方式與任務 5.3，並取代 `add-screen-realtime-updates` 移除 `SubscribePage` 的步驟；`add-graphics-edit-locks` 的路徑改用 `/api/subsystem-graphics/{subsystemId}/pages/{pageId}/lock`；`add-point-board-pages` 任務 2.1 的放置表沿用本變更的識別方式。
- 不在本次範圍：`scada_devices.category_code` 與 `scada_demand_configuration` 會影響用量計算，與能源功能一起處理（`add-energy-meter-insights`）。
