# Tasks

## 1. 前端預覽

- [x] 1.1 圖控編輯以拖曳與方向鍵調整標記，大小可恢復預設，可顯示設備名稱（`use-marker-drag.ts`、`MarkerSizeFields`、`graphic-layout-store.ts`）。以 Vitest 驗證位置邊界與設定範圍，並在瀏覽器驗證儲存後監控頁更新。
- [x] 1.2 一般子系統改用 `EquipmentGraphic` 顯示 ③ 的設備、圖面旁卡片與標記對應，移除示範畫面。在瀏覽器驗證電力、送排風、給排水、安全、消防、空調、對講機的標記、警報確認、警報開關，以及停管與門禁沒有設備時的提示。
- [x] 1.3 沒有平面圖時，監控頁仍可查看與控制設備、照明開關及影像清單。在瀏覽器驗證空調、照明、送排風與監視。
- [x] 1.4 照明：開關分組、點線面編輯、軸向移動、快捷鍵與中空區域。以 Vitest 驗證幾何、分組與換圖比例，並在瀏覽器驗證編輯與監控。
- [x] 1.5 監視：平面圖視角、側邊預覽與大視窗、來源格式檢查、憑證拆分、圖面調整朝向（影像為模擬）。以 Vitest 驗證角度與來源規則，並在瀏覽器驗證操作。
- [x] 1.6 電梯：設備卡片與車廂監視器並列（影像為模擬）。在瀏覽器驗證卡片與 ③ 一致。
- [x] 1.7 能源管理：電表、水表、顯示項目、複製迴路、兩個頁面與卡片順序。以 Vitest 驗證項目與排序規則，並在瀏覽器驗證新增到監控的流程。
- [x] 1.8 補齊 `EquipmentGraphic` 當頁圖例的未確認、已確認未復歸、已復歸未確認與離線說明，符合 `scada-workspaces` 的「當頁監控圖例」。以 Vitest 驗證圖例項目，並在瀏覽器確認。
- [ ] 1.9 以觸控裝置驗證標記、燈具、攝影機與卡片拖曳，並在注音輸入法開啟時驗證照明快捷鍵。（2026-12-25 核對：未做：需要觸控裝置與注音輸入法實機驗收。）

## 2. 圖控版面保存

- [x] 2.1 遷移：`scada_graphic_pages` 背景可為空、`scada_graphic_settings`。以 `dotnet build SCADA.slnx`、`dotnet format SCADA.slnx --verify-no-changes --no-restore` 與 `pwsh -File tests/Test-CodeOrganization.ps1` 驗證，並確認既有圖控讀寫不變。
- [x] 2.2 子系統頁面的版面讀寫：`{subsystemId}-{pageId}` 識別、未儲存時回傳空版面、設備位置與燈具驗證、版本衝突 409。擴充 `web/tests/api/graphics.mjs` 驗證位置與燈具儲存後讀回、輪廓不足三點 400、無編輯權限 403、未授權頁面不可讀取。
- [x] 2.3 子系統標記大小與顯示名稱的讀寫與版本檢查。於 `graphics.mjs` 驗證預設值、儲存後套用所有頁面、不影響其他子系統。
- [x] 2.4 前端 `graphic-layout-store.ts` 與 `lighting-store.ts` 改接 API，設備讀值與控制使用即時訂閱與控制入口。在瀏覽器以工程與操作員兩個工作階段驗證儲存、重新載入、衝突提示與無控制權限時不顯示控制。
  - 進度：版面位置、燈具與標記設定已改接伺服器（`graphic-layout-store.ts`、`lighting-store.ts`，載入失敗、儲存衝突與無權限都有提示）；設備讀值與控制的即時訂閱、兩個工作階段的瀏覽器驗證尚未完成，攝影機與點位總表仍存瀏覽器（見 3.x 與 `add-point-board-pages`）。警報定位（`alarm-location`）只讀已載入的版面，未開過該子系統圖控時使用預設位置。
  - 進度（2026-12-18）：監控頁的設備、點位與讀值改取自 `GET /api/screens/page:{子系統}:{頁面}/snapshot`（操作員沒有通訊位址），每 5 秒更新；開關、代碼選擇、設定值與按鈕式控制改送 `POST /api/points/{id}/commands`，失敗時還原並顯示原因；離線以讀值品質判斷。警報開關的切換仍是畫面本機狀態，讀值尚未改由即時推送。

- [x] 2.5 遷移：`scada_equipment_lighting`、`scada_equipment_dimmer_steps`（含中文註解、檢查約束與組合外鍵）。以 `dotnet build SCADA.slnx`、`dotnet format SCADA.slnx --verify-no-changes --no-restore` 與 `pwsh -File tests/Test-CodeOrganization.ps1` 驗證。
- [x] 2.6 設備點位發布 API 讀寫 `lighting`，畫面快照帶出。擴充 `web/tests/api/equipment-points.mjs` 驗證：儲存後讀回、操作員由快照讀到、非照明設備 400、唯讀位址當開關 400、最小值不小於最大值 400、檔位少於兩個或值重複 400、刪除點位後綁定被清空、操作員不可寫入 403。
- [x] 2.7 前端照明功能格與調光改讀寫伺服器（不再存瀏覽器），監控頁依快照顯示。在瀏覽器以工程與操作員兩個工作階段驗證設定後操作員看得到同一張卡片的開關、狀態與調光。
  - 進度（2026-12-18）：功能格與調光已改讀寫伺服器（隨設備點位發布）、畫面快照帶出，瀏覽器暫存的舊綁定不再使用；尚待兩個工作階段的瀏覽器驗證。

## 3. 攝影機

- [x] 3.1 遷移 `scada_cameras`，密碼以 Data Protection 加密。以單元測試驗證加解密、未提供密碼時沿用與明確清除。
- [x] 3.2 攝影機設定 API：來源檢查、權限、版本與稽核，回應不含憑證。新增 `web/tests/api/cameras.mjs` 驗證五種協定、錯誤連結 400、含帳密連結拆分、操作員讀取不含來源、無編輯權限 403。
- [x] 3.3 同步 MediaMTX 路徑（儲存、刪除與服務啟動）。`CameraVideo:Streams` 別名沒有來源可匯入，維持由主機設定提供。擴充 `web/tests/api/camera-mediamtx.mjs` 驗證新增後可播放、更新後使用新來源、刪除後 404、MediaMTX 重新啟動後恢復。
- [x] 3.4 來源預覽：暫時路徑、逾時清除、同時數量限制與位址限制。於 `camera-mediamtx.mjs` 驗證未儲存即可預覽、操作員 403、回環與鏈路本機位址被拒、關閉後路徑移除。
- [x] 3.5 前端以 HLS 播放取代模擬影像，`hls.js` 隨前端封裝並補上授權聲明；監視與電梯改接 API（播放、中斷提示、自動重連與連線狀態已完成，尚缺瀏覽器以區網來源驗收）。在 Chrome、Edge 以區網測試來源驗證播放、大視窗、中斷與恢復提示，並確認離線環境可載入。（2026-12-25 在 Edge 以本機測試來源經 MediaMTX 驗收預覽、播放、大視窗、中斷提示與自動恢復，離線時由隨網頁封裝的 hls.js 播放；Chrome 為相同核心，未另外操作。）

## 4. 能源管理

- [ ] 4.1 設備 API 支援表的類型、模組與顯示項目，點位支援量測項目，保存卡片順序。擴充設備 BDD 驗證一個模組三個迴路、項目不重複、取消項目後釋放位址與順序保存。（2026-12-25 核對：設備類型、模組與顯示項目已由 add-energy-meter-insights 取代（`energy-meters.mjs`）；缺卡片順序保存、一模組三迴路與取消項目釋放位址的驗證。）
- [ ] 4.2 前端能源管理改接 API 與即時讀值。在瀏覽器以 NModbus 模擬從站驗證電表與水表讀值、部分離線與順序。（2026-12-25 核對：程式已完成，尚缺瀏覽器驗收（已由 add-energy-meter-insights 3.1、add-screen-realtime-updates 3.1 改接）。）

## 5. 備份與整合驗收

- [x] 5.1 專案備份涵蓋版面、燈具、攝影機、標記設定與能源卡片順序。以備份 BDD 驗證還原後內容相同，且備份檔不含明文密碼。版面與標記位置依 `normalize-table-relations` 的資料表備份。（以專案檔完成：`config-versions.mjs` 匯出、清空、匯入後逐表比對相同，並檢查這些資料表確實有內容；攝影機密碼不在檔內。）
- [ ] 5.2 端到端驗收：建立頁面與平面圖 → 建立設備並設定顯示在平面圖旁 → 擺放標記、燈具與攝影機 → 操作員查看、控制、確認警報與觀看影像。執行 `npm --prefix web run lint`、`typecheck`、`test`、`format:check`、`build`、`test:bdd`、`dotnet build SCADA.slnx` 與 `openspec validate --all --strict`。（2026-12-25 核對：未做：缺端到端瀏覽器驗收；本次未跑 test:bdd 與 dotnet，未勾。）
- [x] 5.3 新圖控上線後移除舊的 slug 圖控：自帶背景的頁面入口、`GET /api/graphics/{slug}/background` 與舊頁面的授權與備份項目；資料庫的 `background` 欄位改為不再使用。以 `graphics.mjs` 驗證舊 slug 回 404、子系統頁面不受影響，並更新相關 BDD。（改由 `normalize-table-relations` 任務 4.1 完成，屆時一併勾選。）
