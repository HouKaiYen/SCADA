# Design

## Context

- `scada_points` 只有 `name`、`enabled`、`is_calculated`。協定位址放在 Modbus（`area` + `address`）與 BACnet（`objectType` + `objectInstance` + `propertyId`）對應表，衍生點的規則放在解碼設定。
- `scada_point_samples` 以單一 `double?` 加 `quality`（`good`、`communicationLost`、`indeterminate`）保存所有點位的值。
- 警報由 `scada_alarm_rules` 與 `scada_alarm_sources` 定義，`AlarmMonitor` 以「值等於 `active_value`」判斷，事件記錄 `triggered_point_ids`。
- 點位編輯沿用既有模式：先預覽，發布時檢查修訂號，以 `AuditedOperation` 記錄稽核。點位匯入目前只有 `pointId`、`expectedAddress`、`address` 三欄。
- 圖控版面是 `Marker(PointId, X, Y)` 陣列，以 JSON 存在 `GraphicPage.Layout`，並有頁面版本檢查與備份格式。
- 指令可寫入與回授點位的設定寫在 appsettings 的 `EquipmentControl:Points:{id}`。
- 正式的工程區圖控編輯與監控顯示由 `split-scada-engineering-monitoring` 2.x 建立。`/icons` 已有多點位設備的前端示範（`MultiPointEquipmentPreview`）。

## Goals / Non-Goals

**Goals:**

- 點位語意只放在點位與角色目錄兩處，圖控、匯入、備份都讀同一份資料。
- 既有點位、圖控和匯入格式在升級後不必修改即可繼續使用。
- 設備卡片元件由 `/icons` 示範演進而來，工程預覽與監控顯示共用同一個元件。

**Non-Goals:**

- 不改變警報規則的判斷方式，也不從角色自動產生警報規則。
- 不新增設備範本或範本連動。
- 不修改點位採集與解碼的流程。

## Decisions

### 1. 訊號型別與角色放在點位上，不另建「設備狀態」層

`scada_points` 新增 `signal_type`（不可為空）、`role_id`（可為空）、`display_override`（JSON，可為空）、`display_order`。另新增唯一索引 `(device_id, role_id)`，只在 `role_id` 不為空時生效。

替代方案是「設備 → 狀態 → 點位」三層，或使用設備類別範本。三層會讓狀態與點位重複描述同一件事，範本則在案場有例外時難以處理。點位直接帶角色，保留了現有「設備 → 點位 → 綁定」結構，固定點位 ID 的換址與引用追蹤也能照常運作。

### 2. 角色目錄的資料形狀

新增 `scada_point_roles`，欄位如下：
- `id`、`code`（唯一，供匯入與內建角色辨識）、`name`、`enabled`、`revision`。
- `feedback_role_id`：只用於指令角色。
- `defaults`：JSON，依訊號型別分組，內容包括圖示、狀態文字對照、單位、小數位和警報狀態值。

內建角色以遷移寫入，`code` 固定。案場可以修改內建角色的名稱與預設值，但不能刪除。

`defaults` 與 `display_override` 使用同一個 JSON 結構，前端以「點位覆寫 → 角色在該訊號型別的預設 → 訊號型別通用預設」的順序合併。用 JSON 而不是逐欄位，是因為 DI、AI、MultiState 需要的欄位不同，而且這份設定只供顯示，不參與查詢條件。

### 3. 既有點位的訊號型別推定

遷移依位址推定訊號型別：
- Modbus：`discreteInput` → DI，`coil` → DO，`inputRegister` → AI，`holdingRegister` → AI。holding register 讀寫都可能，先推定為 AI，由工程人員改成 AO。
- BACnet objectType：0 → AI，1 → AO，2 → AI，3 → DI，4 → DO，5 → DI，13 → MultiState，14 → MultiState，19 → MultiState。
- 其他情況與衍生點一律為 AI。

推定只在遷移時執行一次，之後以使用者設定為準。

### 4. 顯示用的異常與警報事件分開

卡片上點位的「警報」外觀來自兩個來源：
- 角色顯示設定中的警報狀態值，例如 DI 濾網壓差為 1。
- 該點位出現在未恢復警報事件的 `triggered_point_ids` 中。

兩者任一成立就顯示警報。確認與未確認的記號只來自警報事件。這樣即使案場尚未建立警報規則，圖控也能正確顯示設備異常。警報通知、確認與歷史仍由 Alarms 模組負責，角色不會自動產生警報事件。

替代方案是由角色自動產生警報規則。這會和類比門檻提案重疊，因此留到後續提案處理。

### 5. 設備點位編輯 API

依既有預覽、發布、修訂號的模式設計：
- `GET /api/devices/{id}/points`：回傳設備的點位、訊號型別、角色、覆寫、排序與設備修訂號。
- `POST /api/devices/{id}/points/preview`：驗證並回傳差異，不寫入。
- `PUT /api/devices/{id}/points`：帶修訂號整批發布，修訂號不符時回傳衝突。

設備新增 `points_revision` 欄位。整台設備一起發布，可以在同一筆交易中檢查角色不重複，也讓差異預覽以設備為單位。草稿只存在於前端，不在伺服器保存，與規格「發布前不影響執行中的設定」一致。

角色目錄使用 `/api/point-roles` 的 CRUD，每個角色各自有修訂號。

### 6. 匯入擴充

匯入表頭改為可辨識的欄位集合：
- 必要欄位：`pointId`。
- 位址組合：`expectedAddress` 與 `address` 需同時出現。
- 選填欄位：`signalType`、`role`（填角色 `code`）、`unit`、`decimals`、`stateText`。

檔案只含舊的三欄時，行為與現在相同。空白儲存格代表保留原值，填入 `-` 代表清除角色或覆寫。驗證錯誤沿用現有的逐列錯誤回報，整批有錯就不可發布。

### 7. 圖控版面

`Marker` 擴充為 `PointId` 與 `DeviceId` 二選一，再加上 X、Y。版面 JSON 讀取時相容舊格式，沒有 `deviceId` 的標記仍是單點位標記。頁面讀取 API 新增 `devices` 區塊，包含設備的點位清單、合併後的顯示設定與配對關係，前端不必再呼叫其他 API。即時訂閱改為訂閱頁面上所有設備點位與單點位標記的點位。圖控備份格式版本加一，還原時接受新舊兩種版本。

### 8. 回授點位解析

控制服務找回授點位的順序：
1. appsettings 明確設定的 `FeedbackPointId`。
2. 同設備中，指令角色所配對回授角色的點位。
3. 都沒有時視為無回授，只回報送出結果。

保留第 1 項，可避免現有案場升級後行為改變。

## Risks / Trade-offs

- [holding register 推定為 AI，實際上是 AO 指令] → 遷移後在設備點位表格標示「由系統推定」，工程人員確認後清除標示。推定錯誤只影響顯示與卡片控制，不影響控制寫入權限，因為寫入權限仍由 appsettings 的 `Writable` 決定。
- [角色顯示的警報與警報事件不一致，例如畫面紅色但沒有警報通知] → 卡片在只有顯示異常時不顯示確認記號，設備點位表格標示「無對應警報規則」，提醒工程人員補設定。
- [圖控 API 回應變大] → 只回傳頁面上設備的啟用點位，最多 500 個標記的限制仍然適用。
- [角色預設值修改會立即影響所有點位] → 角色編輯畫面顯示受影響的點位數量，發布時記錄稽核。

## Migration Plan

1. 遷移新增欄位與角色表，寫入內建角色，推定既有點位的訊號型別。`role_id` 全部為空，既有畫面不受影響。
2. 部署後端 API 與匯入擴充。舊匯入檔與舊圖控版面照常運作。
3. 部署前端設備點位表格與設備標記元件。
4. 回復時：前端可以直接退版。後端退版前需要確認沒有設備標記；若已有，先從圖控移除，再執行反向遷移刪除新欄位與角色表。

## Open Questions

- 內建角色的預設圖示是否要再新增濕度、皮帶等專用圖示。這可以在實作時逐一補上，不影響結構。
