# Tasks

## 1. 案場樓層資料與規則

- [x] 1.1 在 `web/src/features/site/site-floors.ts` 以 TDD 實作 `SiteFloor` 型別、樓層高低解析、批次範圍展開（含 0 樓跳過、顛倒起訖、200 層上限、格式錯誤）、依高低插入、名稱驗證（空白、忽略大小寫重複）、使用中檢查及整層／整列切換。以 `npm --prefix web run test` 驗證 `site-floors.test.ts` 涵蓋規格中各情境。
- [x] 1.2 實作 `site-floor-store.ts` 的 localStorage 讀寫與預設值（3F–12F、id 等於名稱、所有子系統配置全部樓層），結構不符時回到預設值。以 Vitest 驗證預設值、往返保存、損壞資料回退，以及預設樓層 id 與既有 `…-5F` 位置鍵相容。
- [x] 1.3 更新 `docs/development/code-organization.md` 前端目錄說明，加入 `web/src/features/site/` 的職責，並以 `npm --prefix web run lint` 與 `format:check` 驗證。

## 2. 案場設定頁

- [ ] 2.1 新增 `SiteFloorList`：由高到低列出樓層，可直接改名、↑↓ 排序、刪除（使用中時拒絕並列出子系統）、單筆新增至最高處、批次新增。在瀏覽器驗證新增 B3～2F 後位於 3F 之下、M1 單筆新增後可移到指定位置、刪除使用中的 B1 被擋下。
- [ ] 2.2 新增 `SubsystemFloorMatrix`：子系統為列、樓層由低到高為欄，第一欄固定、可橫向捲動；啟用勾選、樓層勾選、欄標題整層切換、子系統名稱整列切換，未啟用子系統灰階保留勾選。在瀏覽器驗證整層切換不影響未啟用子系統，且鍵盤可操作所有勾選與標題按鈕。
- [ ] 2.3 改寫 `PreviewSubsystemSettings` 組合兩個區塊，以單一草稿編輯、顯示未儲存提示，儲存前驗證名稱與「已啟用子系統至少一層」，錯誤就近顯示且不寫入。在瀏覽器驗證儲存後重新整理仍保留設定，驗證失敗時已儲存設定不變，並通過 lint、typecheck 與 format。

## 3. 圖控依配置呈現樓層

- [ ] 3.1 將 `GraphicViewProps.floor`、`useFloorState`、各子系統圖控元件、`IntercomFloorPlan`、`LightingCircuitPreview` 與 `previewFloorImage` 改為使用 `SiteFloor`（鍵用 id、文字與點位代碼用名稱），移除 `previewFloors`。以 `npm --prefix web run typecheck` 與 `test` 驗證，並確認 `/icons` 圖例頁顯示不變。
- [ ] 3.2 `GraphicFloorRail` 與 `PreviewGraphic` 改讀子系統配置樓層：由高到低顯示名稱、預設選最低層、位置鍵改用 `floor.id`，無樓層時顯示提示與前往案場設定的連結。在瀏覽器驗證停管只配置 B3–B1 時監控導覽為 B1、B2、B3 並預設 B3，未設定過的瀏覽器仍顯示 12F–3F 且舊的 5F 位置保留。

## 4. 整合驗收

- [ ] 4.1 端到端走一次：新增 B3～2F 與 PH、為停管只勾地下層、照明不勾 PH、將 B1 改名後儲存，分別從工程區與監控區開啟停管、照明、空調圖控，確認樓層導覽、名稱與位置符合規格。執行 `npm --prefix web run lint`、`typecheck`、`test`、`format:check` 與 `build` 全數通過。
