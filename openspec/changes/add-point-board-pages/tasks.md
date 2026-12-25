# Tasks

## 1. 前端預覽

- [x] 1.1 「子系統及頁面」可新增點位總表，清單與矩陣標示類型，不提供平面圖上傳；`siteInfo` 的設備頁面選項排除點位總表（`site-pages.ts`、`SitePageList`、`SubsystemPageMatrix`、`point-shared.ts`）。在瀏覽器驗證新增、勾選消防後儲存，消防圖控導覽列出該頁。
- [x] 1.2 點位總表的分區與格子規則：預設內容、新增／改名／排序／刪除分區、不重複加入、分區內排序、移到其他分區、從「設備與點位」放上或拿下、拿掉已刪除項目、群組狀態文字（`point-board.ts`）。以 Vitest 驗證。
- [x] 1.3 圖控編輯點位總表：分區、加入點位／整台設備／警報群組、排序、移到其他分區、儲存（`PointBoardEditor`、`PreviewGraphics`）。在瀏覽器驗證消防預設的受信總機分區、新增「消防水」分區、加入泵浦與水箱點位後儲存並重新開啟。
- [x] 1.4 監控點位總表：格子狀態與著色、群組視為一點、明細含設備卡片與警報列、確認、全部恢復，明細固定在畫面內（`PointBoardMonitor`、`BoardTile`、`board-context.ts`）。在瀏覽器驗證模擬 4F 偵煙後群組顯示 1 點觸發並提示未確認、確認後停止提示、設備格顯示「停止」與「1 則警報」、主控台無錯誤。
- [x] 1.5 移除消防的受信總機與設備平面圖分頁（`features/fire/`、路由與版面判斷），受信總機設備仍不畫在平面圖。在瀏覽器驗證消防 3F 平面圖仍顯示泵浦與水箱。
- [x] 1.6 設備與點位可出現在任何子系統的平面圖頁與點位總表：`placements`、單點標記、出現的頁面彈出視窗（`equipment-pages.ts`、`point-marker.ts`、`EquipmentGraphic`、`PagePlacementFields`）。以 Vitest 驗證放置與單點標記規則，並在瀏覽器驗證 FP-01 出現在給排水 3F、故障點位成為安全 5F 的單點標記、視窗關閉後移除。
- [x] 1.7 格子四種顯示方式（分區預設、格子另設）與格線擺放：欄數、拖曳移動、拉角調整大小、方向鍵、輸入欄列寬高、重疊時不放置、減少欄數與移到其他分區時改為自動排入（`board-grid.ts`、`BoardGridEditor`、`PointBoardEditor`）。以 Vitest 驗證放置規則，並在瀏覽器驗證分區改為圖示、拖曳到第 10 欄第 5 列並放大為 3×2、儲存後監控位置相同。
- [x] 1.8 卡片模式：格子內顯示設備卡片並可操作，單一點位只列該點位與其控制，編輯時顯示控制但不可操作（`use-board-view.ts`、`BoardTile`、`deviceOf` 的 `onlyPointId`）。在瀏覽器驗證 AHU-01 卡片在監控關閉啟停後顯示停止與實際值一致、編輯時看得到開關但點選不會改變。
- [x] 1.9 警報群組可在「警報」步驟選圖示，未選時依分類預設；總表與平面圖共用確認狀態（`alarm-groups.ts` 的 `groupIcon`、`AlarmGroupTable`）。以 Vitest 驗證預設圖示，並在瀏覽器驗證 4F 火警改為水位圖示、兩點觸發時顯示警報框與數字 2。
- [x] 1.10 所見即所得編輯：單一畫面、分區放在 24 欄整頁格線（拖曳標題列、拉角、方向鍵、輸入）、拖到右側縮小寬度、設定列與加入選單在版面上方、監控明細改為覆蓋、窄螢幕上下排（`board-layout.ts`、`use-grid-drag.ts`、`BoardPageEditor`、`BoardSettings`、`SectionTiles`）。以 Vitest 驗證分區放置與高度估算，並在瀏覽器驗證受信總機與消防水左右並排、監控高度與編輯相同（760px、160px）、開啟明細後版面不變、拖到分區下方空白時預覽框只標示目標大小。
- [x] 1.11 自動排版：依畫面文字寬度決定格子寬度並依序排列，不改變分區的位置與大小（`auto-arrange.ts`、`arrangeTiles`）。以 Vitest 驗證排列規則，並在瀏覽器驗證兩個分區並排後被截斷的格子由 22 格降為 0。
- [x] 1.12 格子不小於內容：拖曳、Shift 加方向鍵與輸入寬高時，寬度不截斷文字、高度不需捲動，卡片高度依目標寬度暫時設寬量測；自動排版套用相同下限（`tile-measure.ts`、`minSpan`、`use-grid-drag.ts` 的 `minSpan`）。以 Vitest 驗證最小欄列換算，並在瀏覽器驗證 AHU-01 卡片縮到最小時不捲動（下方空白 17px）、10F 火警維持 2×2、往左縮窄停在標題文字寬度。
- [x] 1.13 在瀏覽器補驗證：恢復後再次發生需重新確認、刪除已放上總表的點位後總表不再顯示、圖控有未儲存變更時切換頁面會詢問、受信總機與可控制點位的視窗只列點位總表、可控制點位單獨以卡片放上時可操作。
- [x] 1.14 在窄螢幕以瀏覽器確認分區上下排（390 寬度已確認沒有橫向捲軸），格子保留看得到名稱的寬度並自動換行、卡片佔整列（`narrow-order.ts`、`point-board.css`）。觸控操作移到日後的手機 App（使用者決定 2026-12-25）。

## 2. 後端

- [x] 2.1 遷移：`site_pages.kind`（既有為 `plan`）與 `scada_equipment_placements`、`scada_point_placements`（主鍵為項目、`subsystem_id`、`page_id`，外鍵隨頁面、設備、點位連帶刪除，附中文註解）。以 `dotnet build SCADA.slnx`、`dotnet format SCADA.slnx --verify-no-changes --no-restore` 與 `pwsh -File tests/Test-CodeOrganization.ps1` 驗證，並確認既有案場設定讀寫不變。
- [x] 2.2 案場設定 API 支援 `pages[].kind`：點位總表不可設定平面圖、既有頁面不可改類型、設備所在頁面不可為點位總表。擴充 `web/tests/api/site-configuration.mjs` 驗證新增點位總表後讀回、帶 `planId` 400、改類型 400、操作員修改 403。
- [x] 2.3 圖控版面接受 `board` 結構：分區（欄數 4–24、預設顯示方式、整頁位置）與格子（顯示方式、位置）格式、同頁不重複、格子位置不超出分區欄數且不重疊、分區位置不超出 24 欄且不重疊、未儲存時回傳空版面。擴充 `web/tests/api/graphics.mjs` 驗證儲存後讀回、重複項目 400、超出欄數或重疊 400、舊 revision 409、無編輯權限 403、未授權頁面不可讀取。
- [x] 2.4 設備與點位 API 讀寫另外放置的平面圖頁：拒絕點位總表、專用畫面子系統、受信總機與可控制點位的平面圖放置，刪除頁面、設備或點位時一併移除。擴充設備 BDD 驗證放置後讀回、各項拒絕 400、刪除頁面後放置消失。
- [x] 2.5 監控快照與即時推送包含另外放置的設備與點位、點位總表的格子，共用 `PageContentReader`；單獨放置的點位不帶出設備的其他點位，訪客只含開放子系統。擴充 `web/tests/api/realtime-screens.mjs` 與 `public-view-scope.mjs` 驗證。
- [x] 2.6 警報群組保存 `icon`，只接受已知圖示。擴充警報群組 BDD 驗證儲存後讀回、未知圖示 400、未設定時回傳空值。

## 3. 前端改接 API

- [x] 3.1 點位總表內容與「設備與點位」的總表勾選改讀寫圖控版面 API，409 時提示已被更新並重新讀取；移除 `point-board-store.ts`。在瀏覽器以兩個工作階段驗證：一方在「設備與點位」勾選、另一方在圖控儲存時後者收到衝突提示，重新讀取後兩邊一致。
- [x] 3.2 `placements` 與頁面類型改讀寫設備與案場設定 API，單點標記位置存入圖控版面。在瀏覽器驗證重新載入後 FP-01 仍出現在給排水 3F、故障單點標記位置保留。
- [x] 3.3 監控點位總表改用即時讀值與共用警報確認，取代預覽模擬。以 NModbus 模擬從站驗證點位離線時群組顯示 N 點離線、恢復後回到正常，確認狀態與警報清單一致。

## 4. 備份與整合驗收

- [x] 4.1 專案備份涵蓋頁面類型、總表內容與另外放置的頁面。以備份 BDD 驗證還原後內容相同。（以專案檔完成：`config-versions.mjs` 匯出、清空、匯入後逐表比對相同，並檢查這些資料表確實有內容。）
- [x] 4.2 端到端驗收：新增點位總表 → 圖控建立分區並加入群組與點位 → 在「設備與點位」把泵浦放到其他子系統的平面圖與總表 → 操作員查看、確認警報。執行 `npm --prefix web run lint`、`typecheck`、`test`、`format:check`、`build`、`test:bdd`、`dotnet build SCADA.slnx` 與 `openspec validate --all --strict`。

## 5. 移除消防設備類型

- [x] 5.1 所在頁面可為點位總表：伺服器移除 `firePanel`、放置限制改看所在頁面是否為總表、遷移舊資料（`equipment-points`、`fire-panel-page` 改為 `board-home-equipment`）。執行相關 BDD 情境與 `dotnet test`。
- [x] 5.2 前端新增／編輯／複製／匯入的頁面選項含點位總表、移除類型欄位、總表加入選單包含所在頁面為該總表的設備。執行 Vitest、tsc、eslint。

## Workflow follow-up

- 封存順序需在 `add-site-floor-config` 與 `add-subsystem-graphics` 之後。
