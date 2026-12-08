# Design

## Context

- 樓層目前寫死在 `web/src/features/graphics/devices/preview-floor.ts` 的 `previewFloors = [3…12]`。`GraphicFloorRail`、`PreviewGraphic` 以數字樓層運作。
- 各子系統圖控元件（Generic、Hvac、HvacEnvironment、Power、Security、Ventilation、`IntercomFloorPlan`、`LightingCircuitPreview`）及 `useFloorState` 都以 `floor: number` 接收樓層。數字只用來組顯示文字（`${floor} 樓`）、點位代碼（`${floor}F-…`）及狀態鍵（`scope`、`useAcknowledgements`），沒有算術用途。
- 子系統啟用存在 localStorage `scada-preview-subsystem-{id}`；工程圖控位置存在 `scada-preview-position-{subsystem}-{n}F`。
- `/engineering/subsystems` 目前由 `PreviewSubsystemSettings` 提供一組啟用勾選框。
- 本次是預覽 UI，沿用 localStorage；後端落地屬 `split-scada-engineering-monitoring` 任務 3.3。

## Goals / Non-Goals

**Goals:**
- 樓層資料模型與規則（範圍解析、插入、驗證、刪除檢查、預設值）集中在可單元測試的純函式。
- 圖控元件改以樓層物件運作，讓日後換成伺服器資料時只需替換資料來源。

**Non-Goals:**
- 不重寫各子系統的模擬資料內容；只把樓層數字換成樓層名稱與識別。
- 不處理多分頁同步；設定在重新進入頁面時讀取。

## Decisions

### 1. 新增 `web/src/features/site/` 模組

案場樓層會被子系統配置、圖控及未來的設備點位共用，屬於案場層級資料而非子系統。放在 `features/site/`，包含：
- `site-floors.ts`：型別 `SiteFloor = { id; name }`、純函式（`parseFloorLevel`、`expandFloorRange`、`insertFloors`、`validateFloors`、`floorUsage`、`toggleFloorColumn`、`toggleSubsystemRow` 等）。
- `site-floor-store.ts`：localStorage 讀寫與預設值。
- `site-floors.test.ts`：Vitest。
- UI 元件 `SiteFloorList.tsx`、`SubsystemFloorMatrix.tsx` 與樣式。

`/engineering/subsystems` 的頁面元件 `PreviewSubsystemSettings`（`features/subsystems/`）改為組合上述兩個區塊並負責整頁儲存。同步更新 `docs/development/code-organization.md` 的前端目錄說明。

替代方案：放在 `features/subsystems/`。樓層之後由點位使用，放在子系統下會造成點位反向依賴子系統，故不採用。

### 2. 資料表示與儲存

- 案場樓層以陣列保存，**由低到高**；UI 清單反轉顯示（由高到低），矩陣直接使用（由低到高）。
- 子系統樓層：`Record<subsystemId, floorId[]>`，floorId 依案場樓層順序排列。
- localStorage 鍵：`scada-preview-site-floors`、`scada-preview-subsystem-floors`，值為 JSON。讀取失敗或格式不符時回到預設值。
- 預設樓層 id 與名稱相同（`'3F'`…`'12F'`），使 `scada-preview-position-{subsystem}-{floor.id}` 與既有 `…-5F` 鍵一致，舊位置自動沿用。新樓層 id 使用 `crypto.randomUUID()`。
- 子系統啟用仍使用既有鍵，避免影響監控總覽的 `isConfigured`。

替代方案：以名稱作為識別。改名會讓配置與位置遺失，違反規格，不採用。

### 3. 樓層高低與批次新增

- `parseFloorLevel(name)`：`B{n}` → `-n`、`{n}F` → `n`（不分大小寫、去空白），其他回傳 `undefined`。
- `expandFloorRange(from, to)`：兩端皆可解析才成立，跳過 0，起訖可顛倒，超過 200 層回傳錯誤；名稱正規化為大寫 `B3`、`2F`。
- `insertFloors(floors, added)`：每個新樓層插在由低到高掃描時最後一個「可解析且高度較低」的樓層之後；若沒有則插在最低處。無法解析的既有樓層不移動。
- 單筆新增放在最高處，由使用者以 ↑↓ 調整（M1、PH 等無法自動定位）。

### 4. 編輯狀態與儲存

- 頁面以單一草稿狀態（樓層、子系統樓層、子系統啟用）編輯，按「儲存案場配置」才寫入 localStorage，與現有配置頁一致，並顯示未儲存提示。
- 儲存前執行 `validateFloors`（名稱非空、不重複）與「已啟用子系統至少一層」，錯誤就近顯示且不寫入。
- 刪除在草稿上即時檢查 `floorUsage`，使用中則拒絕並列出子系統名稱；不需等儲存。

### 5. 圖控改用樓層物件

- `GraphicFloorRail` 接收 `floors: SiteFloor[]`、`selectedId`、`onSelect(id)`，反轉顯示名稱。
- `PreviewGraphic` 讀取該子系統配置的樓層，預設選最低一層；無樓層時顯示提示與 `/engineering/subsystems` 連結（監控路由本來就只允許已啟用子系統，已啟用子系統至少一層）。
- `GraphicViewProps.floor`、`useFloorState`、各子系統元件與 `IntercomFloorPlan` 改為 `SiteFloor`：鍵與 `scope` 用 `floor.id`，顯示文字與點位代碼用 `floor.name`（如「3F」、`B1-door`）。`previewFloorImage` 與 `LightingCircuitPreview` 接受可選樓層名稱，`/icons` 不傳樓層的用法不變。
- `previewFloors` 常數移除，由案場樓層預設值取代。

替代方案：保留數字並以清單索引當作模擬種子。顯示文字仍會是錯的（B1 顯示成「3 樓」），不採用。

## Risks / Trade-offs

- [圖控元件型別變動範圍大] → 純機械替換，以 `tsc --noEmit` 確保全數更新，並在各子系統監控頁實測。
- [樓層多時矩陣過寬] → 第一欄固定、表格容器橫向捲動。
- [localStorage 資料遭手動改壞] → 讀取時驗證結構，不符就使用預設值，不讓頁面崩潰。
- [圖控樓層文字由「3 樓」變成「3F」] → 屬預期變更，已在規格以案場樓層名稱為準。

## Migration Plan

純前端預覽變更，無資料庫遷移。既有使用者首次載入時採預設值，舊的子系統啟用與 3F–12F 位置鍵沿用。回退時還原前端版本即可；新增的 localStorage 鍵會被舊版忽略。
