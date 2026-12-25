# Tasks

## 1. 案場樓層資料與規則

- [x] 1.1 在 `web/src/features/site/model/site-pages.ts` 以 TDD 實作 `SitePage` 型別、樓層高低解析、批次範圍展開（含 0 樓跳過、顛倒起訖、200 層上限、格式錯誤）、依高低插入、名稱驗證（空白、忽略大小寫重複）、使用中檢查及整層／整列切換。以 `npm --prefix web run test` 驗證 `site-floors.test.ts` 涵蓋規格中各情境。
- [x] 1.2 實作 `site-config-store.ts` 的 localStorage 讀寫與預設值（3F–12F、id 等於名稱、所有子系統配置全部樓層），結構不符時回到預設值。以 Vitest 驗證預設值、往返保存、損壞資料回退，以及預設樓層 id 與既有 `…-5F` 位置鍵相容。（過渡用，由 3.3 改為 API 後移除）
- [x] 1.3 更新 `docs/development/code-organization.md` 前端目錄說明，加入 `web/src/features/site/` 的職責，並以 `npm --prefix web run lint` 與 `format:check` 驗證。

## 2. 樓層及子系統頁

- [x] 2.1 新增 `SitePageList`：由高到低列出樓層，可直接改名、↑↓ 排序、刪除（使用中時拒絕並列出子系統）、單筆新增至最高處、批次新增。在瀏覽器驗證新增 B3～2F 後位於 3F 之下、M1 單筆新增後可移到指定位置、刪除使用中的 B1 被擋下。
- [x] 2.2 新增 `SubsystemPageMatrix`：子系統為列、樓層由低到高為欄，第一欄固定、可橫向捲動；啟用勾選、樓層勾選、欄標題整層切換、子系統名稱整列切換，未啟用子系統灰階保留勾選。在瀏覽器驗證整層切換不影響未啟用子系統，且鍵盤可操作所有勾選與標題按鈕。
- [x] 2.3 改寫 `PreviewSubsystemSettings` 組合兩個區塊，以單一草稿編輯、顯示未儲存提示，儲存前驗證名稱與「已啟用子系統至少一層」，錯誤就近顯示且不寫入。在瀏覽器驗證儲存後重新整理仍保留設定，驗證失敗時已儲存設定不變，並通過 lint、typecheck 與 format。

## 2a. 樓層改為頁面

- [x] 2a.1 前端：① 改為「子系統及頁面」，頁面名稱自由（樓層、棟別樓層、機房、系統圖）；③ 的設備位置、篩選、複製與提示同步改為頁面。以 Vitest 與瀏覽器驗證「多棟建築與系統圖」情境，既有預覽資料保留。

## 2b. 頁面配置選取方式

- [x] 2b.1 `SubsystemPageMatrix` 改為整格色塊並支援滑鼠拖曳塗選（預覽、放開生效、Esc 放棄），啟用未配置頁面的子系統時預設選取全部。以 Vitest 驗證 `setFloorBlock`、`selectAllWhenEmpty`，並在瀏覽器驗證拖曳、單格點選、鍵盤與未啟用列不變。

## 2c. 平面圖與子系統順序

- [x] 2c.1 前端：頁面清單上傳、更換、移除平面圖，一張套用多頁，比例不同時提醒（`site-plan.ts`、`site-plan-store.ts`、`PagePlanDialog`）。以 Vitest 驗證套用、比例提醒、移除後不恢復，並在瀏覽器驗證上傳、格式錯誤與共用圖面。
- [x] 2c.2 前端：矩陣拖曳調整子系統順序，各清單與選單依順序顯示並附圖示（`shared/ordering/`、`subsystem-order.ts`、`SubsystemSelect`）。以 Vitest 驗證排序規則，並在瀏覽器驗證各頁順序一致。
- [x] 2c.3 在瀏覽器以滑鼠將圖檔拖入視窗，驗證與選擇檔案結果相同。（瀏覽器內以拖放事件投入 PNG 與不支援的檔案驗證，結果與選擇檔案相同；PagePlanDialog.test.tsx 覆蓋拖入與套用範圍，點位總表不列入。）

## 3. 伺服器端保存

- [x] 3.1 新增 `Modules/Site/` 與 EF Core 遷移，建立 `site_pages`（名稱忽略大小寫唯一）、`site_subsystems`、`site_subsystem_pages`（頁面外鍵 RESTRICT）與 `site_configuration` 版本列，初始無資料。以 `dotnet build SCADA.slnx`、`dotnet format SCADA.slnx --verify-no-changes --no-restore` 及 `pwsh -File tests/Test-CodeOrganization.ps1` 驗證，並確認空資料庫套用遷移後讀取為空白配置。
- [x] 3.2 實作 `GET`／`PUT /api/site/configuration`：已登入可讀、`AccountsModule.Import` 可寫，伺服器端驗證名稱、未知子系統、未知頁面、已啟用子系統至少一頁與刪除使用中頁面，revision 衝突回 409，整份設定單一交易替換並記錄稽核。新增 `web/tests/api/site-configuration.mjs` 並由 `npm --prefix web run test:bdd` 驗證：空白初始配置、成功儲存後另一工作階段讀到新設定、操作員修改 403 且資料不變、未登入 401、各項驗證錯誤 400 且資料不變、舊 revision 409、稽核紀錄含成功與拒絕。同步更新 API 契約文件。
- [x] 3.3 設定頁改用 `site-configuration-api.ts` 載入與儲存，移除 `site-config-store.ts` 及其測試，步驟 key `floors` 與 localStorage 鍵改為 page 命名（型別與欄位已於 `standardize-codebase-architecture` 3.2 改名）；伺服器 400 錯誤對應到頁面或子系統列，409 提示設定已被更新並可重新載入；空白配置時提示先建立頁面。監控總覽與子系統路由改依 API 的子系統啟用狀態，移除 localStorage 的 `isConfigured`／`setConfigured`。以 lint、typecheck、test、format 驗證，並在瀏覽器以兩個工作階段驗證儲存後另一方重新載入可見、同時編輯時後者收到衝突提示、空白配置時監控總覽提示尚未配置子系統。
- [x] 3.4 平面圖與子系統順序的保存：`site_plans`、`site_pages.plan_id`、`site_subsystems.sort_order` 遷移，`POST`／`GET /api/site/plans`，未使用圖檔的清理。擴充 `web/tests/api/site-configuration.mjs` 驗證上傳 PNG 與 JPEG、拒絕 PDF、偽裝副檔名與超過 20 MB、多頁共用、操作員上傳 403、未登入取圖 401，以及順序儲存後依序回傳。

## 4. 圖控依配置呈現頁面

- [x] 4.1 圖控元件改用 `SitePage`（鍵用 id、文字用名稱），移除 `previewFloors`。以 typecheck 與 test 驗證，並確認 `/icons` 圖例頁可正常顯示。
- [x] 4.2 `GraphicFloorRail` 與 `PreviewGraphic` 只列子系統配置的頁面、預設最下方，無頁面或無平面圖時提示並連到「子系統及頁面」。在瀏覽器驗證新增頁面後出現在導覽、沒有平面圖時的提示。
- [x] 4.3 頁面、平面圖與順序改讀 API（依賴 3.3、3.4）。在瀏覽器驗證停管只配置 B3–B1 時監控導覽為 B1、B2、B3 並預設 B3，改名後導覽顯示新名稱且標記位置保留。

## 5. 整合驗收

- [x] 5.1 端到端走一次：從空白配置建立 B3～12F 與 PH、啟用停管並只勾地下層、啟用照明且不勾 PH、將 B1 改名後儲存，以操作員工作階段確認監控總覽只列出已啟用子系統；第 4 組完成後再確認圖控頁面導覽與名稱。執行 `npm --prefix web run lint`、`typecheck`、`test`、`format:check`、`build`、`test:bdd` 與 `dotnet build SCADA.slnx` 全數通過。（瀏覽器已走完：批次建立 B3～12F 與 PH、停管只勾地下層、照明不含 PH、B1 改名後儲存；操作員總覽與圖控頁面導覽一致。）
