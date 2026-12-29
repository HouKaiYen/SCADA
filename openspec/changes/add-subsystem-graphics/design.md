# Design

## Context

前端預覽已完成並經使用者試用，資料存在瀏覽器：

| 內容 | 前端位置 | 目前的資料 |
|---|---|---|
| 一般子系統 | `features/graphics/`（`EquipmentGraphic`、`PinnedCards`、`DevicePlan`） | 設備取自 ③ 的預覽資料，位置、大小、文字存 localStorage |
| 照明 | `features/lighting/` | 開關取自 ③，燈具存 localStorage |
| 監視、電梯 | `features/surveillance/`、`features/elevator/` | 來源設定存 localStorage，影像為模擬；密碼不保存，只記錄是否已輸入 |
| 能源管理 | `features/energy/`、`features/equipment/model/meter.ts` | 表與項目存於 ③，順序存 localStorage，讀值為示範 |

後端現況：
- `GraphicPage`（`scada_graphic_pages`）以 `slug` 識別，含背景圖、JSON 版面與版本檢查；查看授權、即時訂閱與備份都以 `slug` 為資源。
- `CameraStream` 將 MediaMTX 的 HLS 轉為同來源端點並檢查 `camera-view`，攝影機別名與路徑寫在主機設定 `CameraVideo:Streams`，來源連結在 MediaMTX 設定中。

## Goals / Non-Goals

**Goals:**
- 保留使用者確認過的操作，只替換資料來源。
- 沿用圖控版本檢查、授權、即時訂閱、控制入口與影像代理，不另建平行機制。

**Non-Goals:**
- 溫濕度連動。使用 `equipment-control` 的一般連動規則，在「排程與連動」設定；圖控頁不另設連動面板（使用者 2026-12-26 確認，示範面板已移除）。
- 攝影機自動探索（ONVIF）、雲台控制、錄影回放。
- 在平面圖同時疊加多個子系統。

## Decisions

### 1. 共用一個設備圖控

一般子系統共用 `EquipmentGraphic`，設備來自 ③，不再為每個子系統維護示範畫面。子系統差異只剩少數條件：空調的連動示範、對講機警報時自動展開。

圖面旁顯示以設備為單位，由工程人員在 ③ 設定。只有數值的設備排前面並放大，其餘依設備清單順序。

替代方案：
- 以點位為單位釘選：設定較細，但會把同一台設備拆開，控制與讀值分離，不採用。
- 卡片浮在圖面上：會遮住平面圖，不採用。

### 2. 圖控版面沿用 GraphicPage

- 每個子系統與頁面的組合對應一筆 `GraphicPage`，`slug` 為 `{subsystemId}-{pageId}`（最長 48 字元，低於 64 上限）。授權、訂閱、版本檢查與備份可直接沿用。（2026-12-24 更新：識別方式改為子系統與頁面兩欄，見 `normalize-table-relations`）
- 背景改為可空值：這類頁面的平面圖取自 `site_pages.plan_id`（見 `add-site-floor-config`）。既有自帶背景的圖控不變。
- 首次儲存前沒有資料列，讀取時回傳空版面與版本 0。授權介面列出已配置的子系統頁面，不要求先儲存版面。
- `layout` 依子系統保存設備位置或燈具，皆為 JSON。設備位置以 `equipmentId` 對應，設備刪除後忽略。（2026-12-24 更新：設備與點位位置改存獨立資料表並關聯，`layout` 只留燈具與總表分區，見 `normalize-table-relations`）
- 標記大小屬於子系統，保留舊版名稱設定供相容：新增 `scada_graphic_settings(subsystem_id PK, marker_size, show_labels, revision)`。

替代方案：另建子系統圖控資料表。會重做授權、訂閱與備份，不採用。

### 3. 照明

- 燈具保存在該頁 `layout.lights`，以 `switchId`（控制點位 ID）歸屬開關。伺服器檢查燈具 ID 不重複、輪廓至少三點與座標範圍；`switchId` 不存在時仍接受，供「開關已移除」的燈具保留。
- 座標以 1515×1080 的基準保存，顯示時依圖面比例換算垂直座標，換圖後維持相對位置。
- 中空區域以外框加多個空洞輪廓表示，不合併為單一自交多邊形，編輯與點選較單純。

### 3b. 照明功能格

- 照明設備的功能格綁定存在獨立的資料表，不放進 `scada_equipment`：
  - `scada_equipment_lighting`（`equipment_id` 主鍵，沒有資料列代表沒有設定功能格）：`switch_point_id`（開關控制點位）、`dimmer_mode`（`stepless` 或 `steps`）、`dimmer_point_id`、`dimmer_min`、`dimmer_max`。點位以（設備, 點位）組合外鍵限制為同設備，刪除點位時只清空該欄（`ON DELETE SET NULL (欄位)`）。
  - `scada_equipment_dimmer_steps`（`equipment_id`、`step_order` 主鍵）：`name`、`value`，同設備內 `value` 不可重複。
- 狀態顯示沿用設備的 `run_point_id`（運轉狀態點位），不另存。
- 隨「整批發布設備點位」一起讀寫：發布內容新增 `lighting`，與點位同一個交易與修訂號；回應與畫面快照帶出 `lighting`。`lighting` 為 null 代表沒有設定（舊設備沿用點位推算），空物件代表已設定但每格都空。
- 伺服器檢查：只有照明子系統的設備可設定；開關與調光點位須是該設備的可控制點位且互不相同；調光方式、範圍與檔位符合規格；不符合回 400 並指出欄位。
- 檔位拆成獨立資料表而不用 JSON 欄位：值的唯一與排序由資料庫保證，也符合專案的正規化原則。

### 4. 攝影機與 MediaMTX

- `scada_cameras` 存監視頁面的攝影機：`id uuid`、`page_id`、頁面內不重複的 `number`（顯示為 CAM-01，由伺服器取下一個可用號碼）、`name`、`x`、`y`、`bearing`、`field_of_view`、`revision`。`scada_elevator_cameras` 以電梯的 `equipment_id` 為主鍵。兩張表各有相同的來源欄位 `url`、`username`、`protected_password`；車廂監視器沒有位置與朝向，分表後不需要「兩者擇一」的空值規則。
- 密碼以 ASP.NET Core Data Protection 加密，金鑰不在資料庫；應用程式名稱固定，`DataProtection:KeysPath` 可指定服務帳號專用目錄，Windows 上以 DPAPI 保護。API 以 `hasPassword` 表示；更新時未提供密碼代表沿用，明確清除才移除。金鑰遺失時視為沒有密碼，需重新輸入。
- SCADA 透過只綁定本機回環的 MediaMTX 控制 API 管理 `scada-<識別碼>` 路徑，現場自行設定的路徑不動。背景工作以資料庫為準核對：設定變更後立即執行，另外每 10 秒核對一次，因此 MediaMTX 重新啟動、頁面或電梯連帶刪除攝影機都會跟上。`CameraVideo:Streams` 的固定代號維持由主機設定提供，不匯入資料庫。
- 攝影機只在有人觀看時連線。圖面與清單的「影像中斷」由伺服器每 20 秒試連攝影機連接埠判斷；SRT 使用 UDP，無法判斷時不標示。
- 伺服器本機位址預設拒絕；錄影軟體與 SCADA 同一台主機時，由主機設定 `CameraVideo:AllowLocalSources` 開放。
- 播放沿用 `/api/cameras/{camera}/index.m3u8`。Safari 使用原生 HLS，其他瀏覽器使用隨前端離線封裝的 `hls.js`。
- 預覽建立短效的暫時路徑，限圖控編輯權限、限制同時數量並在關閉或逾時後移除。伺服器只接受允許的協定，拒絕回環、鏈路本機位址與解析到這些位址的主機名稱，避免預覽被用來探測主機服務。

替代方案：瀏覽器直接播放 RTSP。瀏覽器不支援，且會暴露內網位址與憑證，不採用。

### 5. 電梯

電梯就是 ③ 的設備，監控頁使用與預覽相同的設備卡片。車廂監視器以 `equipment_id` 關聯，設備刪除時一併移除並清除 MediaMTX 路徑。

### 6. 電表與水表

- `scada_equipment` 新增 `meter`（JSON：`kind`、`moduleId`、`items`），設備點位新增 `meter_item`，同一設備內不重複。讀值、離線與歷史沿用一般設備點位。
- 卡片順序：`scada_equipment.display_order`，僅能源管理使用。
- 用量與趨勢沿用既有 `EnergyUsageController`，以累計項目的點位查詢。

### 7. 沒有平面圖

監控頁只把圖面換成說明，設備卡片、照明開關與影像清單照常顯示，避免少一張圖就無法控制。編輯頁因為需要圖面擺放，改為提示並連到「子系統及頁面」。

## Risks / Trade-offs

- [圖控由示範設備改為實際設備，沒有設備的頁面變成空白] → 明確提示並連到 ③。
- [設備很多時圖面旁卡片過長] → 預設不顯示，側邊獨立捲動，不影響圖面。
- [未顯示在圖面旁的安全設備，警報開關需點標記才能操作] → 使用者已確認；重要區域可自行勾選。
- [MediaMTX 與資料庫不同步] → 以資料庫為準，儲存後與啟動時同步，失敗時攝影機標示無影像並記錄，不回滾其他設定。
- [攝影機憑證外洩] → 加密保存、不回傳、不寫入紀錄；備份依 `project-backup` 的保護規則處理。
- [H.265 來源在部分瀏覽器無法播放] → 預覽時即可發現並提示改用 H.264 子串流，首版不轉碼。

## Migration Plan

1. 先部署 `add-site-floor-config` 與 `add-equipment-point-mapping` 的後端。
2. 套用本變更的遷移；既有 `GraphicPage` 保留，新頁面在首次儲存時建立。
3. 匯入攝影機別名，由工程人員補上來源並預覽確認。
4. 部署前端。瀏覽器中的預覽資料不匯入。
5. 回退時還原應用程式版本與資料庫備份，MediaMTX 恢復原設定檔。

## Open Questions


## Resolved Questions

- 既有以 `slug` 建立、自帶背景的舊圖控：新圖控上線後移除（2026-12-14 決定）。目前沒有案場使用，「子系統及頁面」已可建立系統圖頁面，保留會讓授權、訂閱與備份維持兩種頁面。`GraphicPage` 資料表保留供子系統頁面使用。
- 標記大小依子系統保存。名稱與卡片各自依設備保存，沿用圖控 settings 的版本檢查，只送出變動的設備。EF Core 遷移將舊的名稱開關套到既有設備，保留原卡片設定。

- 平面圖設備的兩個顯示選項放在編輯模式的標記卡片底部。獨立點位標記也共用所屬設備的設定。監視子系統的影像與設備卡片維持專用設定入口。
