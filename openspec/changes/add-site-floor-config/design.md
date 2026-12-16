# Design

## Context

- 樓層目前寫死在 `web/src/features/site/api/preview-floor.ts` 的 `previewFloors = [3…12]`。`GraphicFloorRail`、`PreviewGraphic` 以數字樓層運作。
- 各子系統圖控元件（Generic、Hvac、HvacEnvironment、Power、Security、Ventilation、`IntercomFloorPlan`、`LightingCircuitPreview`）及 `useFloorState` 都以 `floor: number` 接收樓層。數字只用來組顯示文字（`${floor} 樓`）、點位代碼（`${floor}F-…`）及狀態鍵（`scope`、`useAcknowledgements`），沒有算術用途。
- 已完成的第一階段：`web/src/features/site/` 的樓層規則純函式、`SitePageList`、`SubsystemPageMatrix` 與 `/engineering/subsystems` 設定頁，暫以 localStorage（`site-config-store.ts`）保存。子系統啟用存在 `scada-preview-subsystem-{id}`。
- 後端慣例：模組放在 `src/Scada.Server/Modules/<Feature>/`，EF Core 遷移位於 `Database/Migrations`；圖控儲存以 `PUT` 加 revision 檢查、衝突回 409；工程修改使用 `AccountsModule.Import`（管理員、工程人員）政策；API 契約以 `web/tests/api/*.mjs` BDD 驗證。

## Goals / Non-Goals

**Goals:**
- 樓層規則集中在前端可單元測試的純函式，伺服器端另以相同規則驗證，畫面即時提示、伺服器把關。
- 案場配置以單一文件讀寫，讓畫面整頁編輯、一次儲存，並以版本避免覆蓋。

**Non-Goals:**
- 各子系統圖控的內容屬於 `add-subsystem-graphics`，本變更只提供頁面、平面圖與順序。
- 不做即時推播設定變更；其他使用者重新載入後讀到新設定。
- 不搬移既有 localStorage 資料；初始配置為空白（見 spec「初始案場配置」）。

## Decisions

### 0. 以「頁面」取代「樓層」

全案場共用一份名稱自由的頁面清單，子系統以矩陣勾選使用的頁面；設備位置、警報文字與篩選都以頁面表示。沿用原本的識別、排序與勾選操作，已儲存的預覽資料不需轉換。

- 資料庫與 API 使用 `page` 命名。前端型別與欄位已在 `standardize-codebase-architecture` 任務 3.2 改為 `SitePage`、`pageId`；步驟 key `floors` 與 localStorage 鍵暫時沿用，於任務 3.3 改接 API 時一併改名。
- 替代方案：棟與樓層兩層結構，無法表示系統圖；每個子系統各自建頁面，相同樓層要重複建立。皆不採用。
- 取捨：沒有棟的結構，不能一次篩選整棟，以名稱區分。

### 1. 前端模組 `web/src/features/site/`

案場樓層會被子系統配置、圖控及未來的設備點位共用，屬於案場層級資料而非子系統，因此放在 `features/site/`：
- `site-pages.ts`：型別 `SitePage = { id; name }` 與純函式（`parseFloorLevel`、`expandFloorRange`、`insertFloors`、`addFloorRange`、`moveFloor`、`validateFloorNames`、`floorUsers`、各切換函式）。
- `site-configuration-api.ts`：呼叫 `GET`／`PUT /api/site/configuration`，取代 `site-config-store.ts`。
- UI：`SitePageList.tsx`、`SubsystemPageMatrix.tsx`；頁面 `PreviewSubsystemSettings` 組合兩者並負責載入與儲存。

替代方案：放在 `features/subsystems/`。樓層之後由點位使用，放在子系統下會造成點位反向依賴子系統，故不採用。

### 2. 資料庫結構

以 EF Core 遷移新增：
- `site_pages`：`id uuid` PK、`name text`、`sort_order int`（清單由下到上），`lower(name)` 唯一索引。
- `site_subsystems`：`id text` PK（子系統代碼，如 `parking`）、`enabled bool`。
- `site_subsystem_pages`：(`subsystem_id`, `page_id`) PK，`page_id` 外鍵 `ON DELETE RESTRICT`，讓資料庫層也擋下刪除使用中的頁面。
- `site_configuration`：單列，`revision int`。

初始遷移不寫入任何頁面與子系統列；查詢時缺少的子系統視為未啟用、無頁面。子系統代碼的合法清單由伺服器端常數定義，與前端 `preview-subsystems.ts` 一致，未知代碼視為驗證錯誤。

替代方案：以單一 JSON 欄位保存整份設定。實作簡單，但無法用外鍵與唯一索引保證規則，之後設備點位也難以參照頁面 id，故不採用。

### 3. API 契約

- `GET /api/site/configuration`（任何已登入使用者）回傳：
  `{ revision, pages: [{ id, name }]（清單由下到上）, subsystems: [{ id, enabled, pageIds }] }`，涵蓋所有合法子系統。
- `PUT /api/site/configuration`（`AccountsModule.Import`）以相同結構提交整份設定及讀取時的 `revision`：
  - 未登入 401、無權限 403。
  - 結構或規則不符（名稱空白／重複、未知子系統、`pageIds` 指向不存在的頁面、已啟用子系統無頁面）回 400，附欄位錯誤。
  - 移除仍被子系統配置的頁面回 400 並列出子系統（請求內同時取消配置則允許）。
  - `revision` 不符回 409。
  - 成功回 200 與新版本設定，`revision` 加一。
- 新頁面 id 由前端以 `crypto.randomUUID()` 產生，伺服器接受未見過的 uuid 作為新增；請求中未出現的既有頁面視為刪除。整份設定在單一交易中替換。
- 成功與拒絕皆接上既有 HTTP 稽核標記，操作代碼如 `site.configuration.save`。

### 4. 樓層高低與批次新增

- `parseFloorLevel(name)`：`B{n}` → `-n`、`{n}F` → `n`（不分大小寫、去空白），其他回傳 `undefined`。
- `expandFloorRange(from, to)`：兩端皆可解析才成立，跳過 0，起訖可顛倒，超過 200 頁回傳錯誤；名稱正規化為大寫 `B3`、`2F`。
- `insertFloors(floors, added)`：每個新樓層插在由低到高掃描時最後一個「可解析且高度較低」的樓層之後；若沒有則插在最低處。無法解析的既有樓層不移動。
- 單筆新增放在清單最上方，由使用者以 ↑↓ 調整（A棟 3F、冰水系統圖等無法自動定位）。
- 批次新增只在前端運作；伺服器只驗證最終清單。

### 5. 編輯狀態與儲存

- 頁面以單一草稿（頁面、子系統頁面、子系統啟用）編輯，按「儲存案場配置」才送出，並顯示未儲存提示。
- 送出前在前端執行相同檢查並就近顯示錯誤；伺服器的 400 錯誤同樣對應到頁面或子系統列。
- 收到 409 時提示「設定已被其他人更新」，提供重新載入，不自動覆蓋。
- 監控總覽與子系統路由改依 `GET` 回傳的 `enabled` 判斷，取代 localStorage 的 `isConfigured`。

### 6. 圖控改用頁面物件

圖控已改用 `SitePage`：鍵用 `id`，顯示文字用 `name`，`previewFloors` 已移除。`PreviewGraphic` 讀取子系統配置的頁面，預設選最下方；目前資料來源仍是瀏覽器，任務 3.3 改接 API。

替代方案：保留數字並以清單索引當作模擬種子。顯示文字仍會是錯的（B1 顯示成「3 樓」），不採用。

### 7. 平面圖

- 平面圖屬於頁面，所有子系統共用。`site_plans`：`id uuid` PK、`name`、`media_type`、`width`、`height`、`content bytea`；`site_pages.plan_id` 可為空，多個頁面可指向同一張。
- `POST /api/site/plans` 上傳並回傳 `id` 與尺寸，伺服器以檔案內容判斷格式；`GET /api/site/plans/{id}` 取得圖檔，需登入，並具任一使用該圖之頁面的查看權限或配置權限。頁面與圖面的對應隨 `PUT /api/site/configuration` 儲存（`pages[].planId`）。成功儲存時清除沒有頁面使用、且上傳超過一天的圖檔，避免刪到其他人尚未儲存的上傳。
- 圖控一律以寬 1515 為座標寬度，高度依圖面比例，標記與線條大小不受原圖解析度影響。標記與攝影機以百分比保存，燈具垂直座標依圖面高度換算，換圖後維持相對位置。
- 預覽版圖檔存在 IndexedDB（localStorage 容量不足），預設 3F–12F 使用內建示範圖；接上 API 後兩者移除。

替代方案：
- 每個子系統各自上傳底圖：相同樓層要重複上傳與更換，使用者選擇不採用。少數例外可另建頁面，只讓該子系統勾選。
- 直接支援 PDF 或 CAD：需要轉檔元件，首版由工程人員先轉成圖片。

### 8. 子系統順序

`site_subsystems` 新增 `sort_order int`，隨案場配置儲存；API 的 `subsystems` 依順序回傳。各處透過 `orderedSubsystems` 取得，不各自排序。

## Risks / Trade-offs

- [前後端各有一份檢查規則可能不一致] → 伺服器為準；BDD 以 API 直接送出違規資料驗證，前端純函式以 Vitest 驗證，兩邊共用規格情境。
- [整份替換在頁面很多時請求較大] → 頁面數有限（數十到數百），單一交易替換可接受。
- [升級後監控總覽沒有子系統] → 屬預期（spec「初始案場配置」），工程區提示先建立頁面並啟用子系統。
- [圖檔較大拖慢頁面] → 單檔上限 20 MB，圖檔以 `id` 長期快取；多頁共用同一張只下載一次。
- [頁面多時矩陣過寬] → 第一欄固定、表格容器橫向捲動。

## Migration Plan

1. 部署含新遷移的後端，資料表建立後為空。
2. 部署前端；工程人員於「子系統及頁面」步驟建立頁面、啟用子系統並配置頁面。
3. 回退時還原應用程式版本；新資料表可保留不影響舊版，或依既有遷移程序移除。舊版的 localStorage 子系統啟用值不受影響。
