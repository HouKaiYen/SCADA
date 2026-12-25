## Context

檢查方式：以系統目錄列出每張表的主鍵、外鍵、刪除規則、沒有外鍵的識別碼欄位與沒有索引的外鍵，再對照寫入與刪除的程式。

## Goals / Non-Goals

**Goals:** 現況資料由資料庫保證一致；刪除項目時不留殘餘，也不需要程式補救。

**Non-Goals:**

- 為歷史紀錄加關聯。操作稽核、控制紀錄、點位位址變更紀錄與警報事件中的設備、點位、頁面都是當時的快照，設備刪除後仍要查得到。
- 拆解排程與連動規則的內容。對象失效時規則要保留並顯示「對象無效」，不可被連帶刪除，引用查詢由 `PointReferenceStore` 提供。
- 為角色授權的子系統加關聯。子系統清單由伺服器常數定義，尚未啟用的子系統也可先授權。

## Decisions

### 1. 圖控版面以子系統與頁面識別

`scada_graphic_pages` 主鍵改為（`subsystem_id`, `page_id`），以組合外鍵連到 `site_subsystem_pages`，刪除時連帶移除。移除 `slug`、`title`（頁面名稱以 `site_pages` 為準）、`media_type`、`background`。`layout` 只留燈具與總表分區。

標記位置拆成兩張表，沿用「設備與點位分表以便加外鍵」的既有決定：

| 資料表 | 主鍵 | 其他欄位 | 外鍵 |
|---|---|---|---|
| `scada_graphic_equipment_markers` | `subsystem_id`, `page_id`, `equipment_id` | `x`, `y`（0–100） | 圖控版面、設備，皆連帶刪除 |
| `scada_graphic_point_markers` | `subsystem_id`, `page_id`, `point_id` | `x`, `y`（0–100） | 圖控版面、設備點位，皆連帶刪除 |

讀寫 API 的回應仍為同一份版面與單一修訂版本，儲存在同一交易內整份取代。設備改到其他頁面時，移除不再出現的頁面上的位置。

替代方案：燈具與總表格子也拆表。它們是自由形狀與排版，沒有獨立查詢需求，且燈具的開關移除後要保留外框，不採用。總表格子引用的項目刪除時維持由讀取端略過。

### 2. 取消頁面前確認

案場設定以整份 `PUT` 儲存。若會移除已有版面的配對，且請求未帶 `removeLayouts: true`，回 409 `layoutsInUse` 並列出子系統與頁面，沿用既有 `inUse` 的回應格式。仍有設備時照舊回 `inUse`，不可用 `removeLayouts` 略過。

連帶刪除只有一個方向：設備或點位刪除會清掉標記位置，版面刪除不會影響設備與點位（2026-12-24 使用者要求）。確認視窗也註明「設備與點位不會刪除」。

### 3. 移除舊圖控

移除 `/api/graphics` 的頁面、背景、樣本與備份路徑、`SubscribePage` 與對應的引用查詢。目前沒有案場使用，前端也未呼叫。攝影機別名不受影響。專案備份由 `add-subsystem-graphics` 任務 5.1 以新的識別方式實作。

### 4. 排程執行紀錄

`scada_equipment_schedule_runs` 主鍵改為（`schedule_id` uuid, `point_id` uuid, `kind`, `scheduled_at`），`kind` 為 `control` 或 `arming`。`schedule_id` 外鍵連到排程並連帶刪除。`point_id` 不加外鍵：點位移除後同一時間點仍不可重複執行，且排程內容本來就允許失效對象。`command_id` 指向控制紀錄，屬於歷史，不加外鍵。

設定檔排程只有文字名稱，無法建立關聯，且與排程頁功能重複，因此移除；設定檔仍有該區段時於啟動記錄警告，避免靜默失效。執行途中排程被刪除時，寫入紀錄失敗視為已取消，不送出控制。

### 5. 警報事件與規則

`scada_alarm_events` 新增必填的 `rule_name`、`rule_category` 與可空的 `rule_page_path`，並由既有規則回填；`rule_id` 改可空，規則刪除時設為空。查詢改讀事件自身的欄位，不再連結規則表。

刪除規則前在同一交易把未復歸的事件標記復歸，否則事件會永遠停在發生中。`scada_alarm_sources` 隨規則刪除。`scada_alarm_rules.automation_rule_id` 外鍵連到連動規則並連帶刪除；刪除連動規則時同樣先復歸。遷移時刪除只為歷史保留的失效規則。

### 6. 可靠度設定以設備為主鍵

`scada_reliability_bindings` 主鍵改為（`equipment_id`, `effective_at`），外鍵連到設備並連帶刪除。`operating_point_id`、`fault_point_id` 改可空，以（`equipment_id`, 點位）組合外鍵連到 `scada_equipment_points`，點位刪除時只清空該欄。

最新一版任一點位為空即需重新選擇；不再以「兩個訊號相同」表示。含空點位的版本不計算時數。移除 `ReliabilityBindingMaintenance` 與以通訊裝置為單位的 API。遷移由運轉點位找出設備，找不到者刪除。

### 7. 索引

新增 `scada_points(device_id)`、`scada_alarm_sources(point_id)`、`scada_alarm_events(rule_id)`。其餘沒有索引的外鍵都在筆數很少的設定表，不加。

## Risks / Trade-offs

- [取消頁面會刪除版面，重新勾選不會恢復] → 儲存前列出受影響的頁面並確認；日後可由設定版本退回。
- [遷移刪除舊圖控、設定檔排程的執行紀錄與失效警報規則] → 警報事件先回填名稱與類別；發布說明列出移除項目。
- [一次改多張表，遷移出錯影響範圍大] → 每個模組各一個遷移與提交，並以含舊資料的資料庫測試升級。

## 完成後核對（2026-12-25）

以系統目錄重新列出 72 張表（含能源設定），共 89 個外鍵欄位。沒有外鍵的識別碼欄位逐項核對如下，沒有應關聯而未關聯者：

| 欄位 | 保留理由 |
|---|---|
| `scada_alarm_events` 的設備、頁面、點位、子系統、觸發點位與 `rule_page_path` | 歷史快照，對象刪除後仍要查得到 |
| `scada_audit_events` 的操作者與對象、`scada_equipment_control_audit` 的點位、排程與被覆蓋的命令、`scada_point_binding_changes` 的點位與操作者 | 歷史快照；操作紀錄另存當時名稱 |
| `scada_equipment_schedule_runs` 的 `PointId`、`CommandId` | 決策 4：點位移除後仍不可重複執行；命令屬於歷史 |
| `scada_role_subsystem_grants.subsystem_id` | 子系統清單由伺服器常數定義，未啟用也可先授權 |
| `scada_tariff_shown_plans.plan_id` | 計價方案代碼由程式定義，不是資料表；費率改存資料庫時（`add-energy-analysis` 3.3）再加關聯 |
| `scada_alarm_rules.page_path` | 儲存點位時由設備位置產生的路徑文字，只用於判斷查看權，不是使用者設定的關聯 |
| `unit_id`、`property_id`、`origin_code` | 通訊協定的編號或點位代碼，不是識別碼 |
