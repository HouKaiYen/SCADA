# Design

## Context

- `web/src/app/preview-routes.tsx` 以路徑 switch 解析頁面：`/engineering` 是三個區塊（案場設定、排程維護、圖控管理清單），`/engineering/subsystems` 為 `PreviewSubsystemSettings`，`/engineering/schedules` 為 `PreviewSchedules detail editing`，`/engineering/graphics/{id}` 為 `PreviewGraphic editing`。
- `PreviewSubsystemSettings`（`add-site-floor-config` 已實作）自行管理草稿、`dirty` 與儲存；目前以 localStorage 保存，日後改為 API。
- 工作區頁首的「工程工作區」連到 `/engineering`。

## Goals / Non-Goals

**Goals:**
- 步驟清單與狀態判斷集中在一處，之後新增步驟內容與完成條件時只需補該步驟的定義。

**Non-Goals:**
- 不實作 ②③⑤⑦⑧ 的設定內容。
- 不做跨步驟的資料快取或全域狀態管理。

## Decisions

### 1. 單一流程頁，步驟以查詢參數表示

使用者選擇單一頁面切換步驟（相對於每步獨立路由或固定側欄）。為保留重新整理與分享，目前步驟放在 `?step=<key>`：`floors`、`communication`、`points`、`graphics`、`alarms`、`schedules`、`accounts`、`backup`。切換時以 `history.pushState` 更新網址，並監聽 `popstate` 讓瀏覽器上一頁可回到前一步。

替代方案：hash（`#floors`）。查詢參數較易與既有路徑解析共存，且舊網址導向時直接組出，採查詢參數。

### 2. 步驟定義集中於 `web/src/features/setup/setup-steps.ts`

```ts
type SetupStep = {
  key: StepKey; number: number; title: string; summary: string;
  status: (context) => 'done' | 'todo' | 'none' | 'pending';
};
```

- `pending`（建置中）為尚無內容的步驟；`none`（可設定）為已有內容但尚未定義完成條件的步驟（④、⑥），不觸發未完成提示。
- `floors` 的狀態由設定來源判斷：至少一個樓層且至少一個啟用的子系統。現階段讀 `loadSiteConfig` 與 `isConfigured`；`add-site-floor-config` 改為 API 後改讀 API 結果。
- 純函式 `defaultStep(statuses)`、`blockingStep(key, statuses)`（回傳在它之前第一個 `todo` 的步驟）以 Vitest 測試。

### 3. 流程頁 `EngineeringSetup.tsx`

- 上方步驟列：`<ol>` 內每步一個按鈕，含編號、名稱與狀態（圖示加文字，不只靠顏色），目前步驟以 `aria-current="step"` 標示。窄版時橫向捲動。
- 中段：未完成提示（若有）→ 步驟內容。
- 下方：「上一步」「下一步」。
- 步驟內容對應：`floors` → `PreviewSubsystemSettings`；`graphics` → `PreviewSubsystemList editing`；`schedules` → `PreviewSchedules detail editing`；其他 → `SetupPlaceholder`，列出該步驟將設定的項目。

### 4. 未儲存變更與狀態更新

`PreviewSubsystemSettings` 新增選用 props：`onDirtyChange(dirty)`、`onSaved()`。流程頁記錄 dirty，切換步驟前以 `window.confirm` 詢問；`onSaved` 觸發重新計算步驟狀態。另以 `beforeunload` 防止關閉分頁時遺失。

### 5. 路由

- `/engineering` → 流程頁（標題「工程建置流程」）。
- `/engineering/subsystems` → `location.replace('/engineering?step=floors')`；`/engineering/schedules` → `?step=schedules`。
- 圖控編輯頁加上「返回圖控」連結到 `/engineering?step=graphics`。

## Risks / Trade-offs

- [單一頁面日後內容變多] → 每步內容仍是獨立功能模組元件，流程頁只負責組合；必要時可改為各步獨立路由而不影響步驟定義。
- [第 ① 步完成條件的資料來源將從 localStorage 換成 API] → 狀態判斷只透過 `setup-steps.ts` 的單一函式取得，替換時只改該處。
- [`window.confirm` 樣式無法自訂] → 預覽階段可接受，之後可換成對話框元件。
