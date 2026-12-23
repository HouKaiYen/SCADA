# Design

## Context

- `web/` 為 React 19、Vite、TypeScript、Vitest，建置輸出到 `src/Scada.Server/wwwroot`。沒有 `vite.config`，開發伺服器不代理後端。
- 資料：約 20 個 `features/*/*-store.ts` 以同步的 `load*`／`save*` 讀寫 localStorage，平面圖存 IndexedDB（`site-plan-store.ts`），讀值與累計時間為示範值。142 個 `.tsx` 中有 32 個直接呼叫 `load*`／`save*`；97 個純邏輯模組與 64 個測試檔不碰儲存。
- 路由：`app/preview-routes.tsx` 的 `switch` 加上 16 處直接操作 `window.location`／`pushState`。登入為示範角色（`sessionStorage` 的 `scada-preview-role`）。
- 後端：Cookie 登入（`POST /api/sessions`、`DELETE /api/sessions/current`、`PUT /api/sessions/current/password`），能力查詢 `/api/capabilities`；驗證失敗多為無內容的 `Results.BadRequest()`；沒有 OpenAPI 文件；SignalR 位於 `/hubs/realtime`；正式部署的 fallback 只涵蓋舊路徑（`/graphics/{slug}`、`/events/{id}` 等）。
- 使用者決定（2026-12-15）：在現有專案改接；模組接上 API 後移除本機實作；採業界常用套件（TanStack Query、React Router 等）。

## Goals / Non-Goals

**Goals:**
- 組件與純邏輯模組盡量不動，只換資料來源；畫面維持使用者確認過的樣子。
- 前後端契約由型別保證，錯誤處理只寫一次。
- 每個模組可獨立改接、獨立驗收，與後端完成順序對齊。

**Non-Goals:**
- 重新設計畫面或組件外觀。
- 離線操作（無伺服器時編輯後再同步）。
- 手機 App。

## Decisions

### 1. 套件

| 用途 | 套件 | 理由 |
|---|---|---|
| 伺服器資料快取 | `@tanstack/react-query` | 載入、錯誤、重試、失效重讀與推送更新快取都是內建 |
| 路由 | `react-router`（資料路由模式） | 深層網址、巢狀版型，`useBlocker` 處理離開確認 |
| 即時 | `@microsoft/signalr` | 與後端 ASP.NET Core SignalR 同源，內建自動重連 |
| API 型別 | 後端 `Microsoft.AspNetCore.OpenApi` 建置時輸出文件，前端 `openapi-typescript` 產生型別、`openapi-fetch` 呼叫 | 契約改變時前端編譯即失敗 |
| 測試 | `msw`、`@testing-library/react`、`jsdom` | 在 Vitest 中模擬 API 並驗證載入、錯誤、衝突畫面 |

皆為 MIT 授權，隨前端封裝離線散布，授權聲明加入散布清單。替代方案：自寫 fetch hook 與路由（使用者選擇不採用）、`axios`（`fetch` 已足夠）、手寫 API 型別（容易與後端不一致）。

### 2. 目錄與組件分層

```
web/src/
  app/            入口、QueryClient、路由表、版型、登入與工作階段
  shared/api/     client.ts（openapi-fetch、Cookie、401／403 處理）、errors.ts（ProblemDetails 解析、欄位對應）、schema.d.ts（產生）
  shared/realtime/ connection.ts（SignalR 連線與狀態）、use-screen.ts（畫面訂閱）、alarm-events.ts
  shared/routing/  導覽、離開確認
  features/<x>/      依 docs/development/code-organization.md（standardize-codebase-architecture）
    api/
      <x>-source.ts   該功能需要的資料操作介面（使用端定義）與 API 實作
      <x>-queries.ts  TanStack Query 的 query／mutation hook，組件只用這層
    components/、hooks/、model/、index.ts  既有組件與純邏輯模組（內容不變）
```

- 介面由功能自己定義（例如 `SiteConfigurationSource { load(); save(config, revision) }`），API 實作放同一檔；測試以 `msw` 模擬 HTTP，不需要第二份實作。
- 組件改用 `use<X>Query`／`use<X>Mutation`，原本 `useState(loadX)` 改為讀取 query 結果，編輯中的草稿仍放組件狀態。
- 純邏輯模組（如 `site-pages.ts`、`schedule.ts`、`rule-graph.ts`）不依賴資料來源，保持不變；前端格式與 API 格式不同時（例如排程 `values[]` 與 `actions`），轉換放在 `<x>-source.ts`。

### 3. 錯誤處理

`client.ts` 統一轉換回應：401 → 清除快取並導向登入（帶回原網址）；403 → `ForbiddenError`；409 → `ConflictError`（含 `code` 與說明）；400 → `ValidationError`（`errors` 欄位路徑對應）；網路錯誤 → `NetworkError`。共用組件 `FormErrors` 在頂端列出全部問題並可跳到欄位，欄位旁的錯誤以路徑查詢。Query 預設重試只用於網路錯誤，400／403／409 不重試。

後端：`OperationResponse` 與 Controller 的 400 改為 `Results.ValidationProblem(errors)`，409 改為帶 `code` 的 `Results.Problem`；狀態碼不變，既有 BDD 只檢查狀態碼者不受影響。新寫或改寫的 API 依 `api-error-responses` 規格回傳內容，既有無內容的 400 由各模組改接時補上。

### 4. 即時更新

單一 SignalR 連線於登入後建立，`withAutomaticReconnect`；連線狀態提供給導覽列。`useScreen(screen)` 在畫面掛載時訂閱、卸載時取消，收到 `ScreenPointSamplesChanged` 以 `version` 比較後寫入該畫面的 query 快取；`ScreenSnapshotRequired` 或重連成功時使該畫面的快照 query 失效重讀。警報事件更新即時警報清單的快取並交給彈窗、聲音與自動跳頁（`add-screen-realtime-updates`）。後端新事件未完成前，沿用既有 `SubscribePage` 與 `PagePointSamplesChanged`。

### 5. 路由與工作階段

以 `createBrowserRouter` 定義路由表，`/engineering/*` 與 `/monitoring/*` 各有版型與權限檢查（loader 讀取 `/api/capabilities`；正式登入完成前暫以示範角色判斷，見任務 2.1）。既有網址與查詢參數（`?step=`、`?page=`、`?view=`、`from=alarm`）全部保留。離開確認以 `useBlocker` 與 `beforeunload` 實作，取代 `EngineeringSetup` 中的自製確認。正式部署 fallback 改為 `/engineering/{**path}`、`/monitoring/{**path}`、`/login` 等前端路由（併入 `split-scada-engineering-monitoring` 任務 1.3）。開發時 `vite.config.ts` 代理 `/api` 與 `/hubs`（含 WebSocket）到本機後端。

### 6. 改接順序與移除本機實作

先以後端已存在的「登入與權限」「軟體授權」試行整套機制，再依後端完成順序：

| 順序 | 前端資料 | 後端來源 |
|---|---|---|
| 0 | 示範登入、`license-store` | 既有 `/api/sessions`、`/api/licensing` |
| 1 | `site-floor-store`、`site-plan-store`、`subsystem-order`、子系統啟用 | `add-site-floor-config` |
| 2 | `communication-store`、`communication-data-store` 的模組與位址 | `add-communication-connections`、`add-device-template-import` |
| 3 | `equipment-store` 的設備與點位、`history-sampling` | `add-equipment-point-mapping`、`add-energy-meter-insights` |
| 4 | `account-store` | `add-scada-role-permissions` |
| 5 | `graphic-layout-store`、`lighting-store`、`camera-store`、`elevator-store`、`point-board-store`、監控讀值 | `add-subsystem-graphics`、`add-point-board-pages`、`add-screen-realtime-updates` |
| 6 | `alarm-store`、`auto-jump` 的警報紀錄、即時與歷史警報 | 警報 API、`add-alarm-jump-targets` |
| 7 | `schedule-store`、`rule-store`、操作紀錄、控制紀錄 | `add-schedule-targets-and-control-history`、`add-automation-rules` |
| 8 | 能源（卡片順序、虛擬電表、需量卸載、費率、分析）、`reliability-store` | 能源各 change、`build-scada-v1` 5.x |

每個模組改接時同一提交移除其 localStorage 實作、示範資料與相關 `Preview` 命名；`useAutoJumpPreference` 等使用者偏好保留在瀏覽器。全部完成後 `PreviewApp`、`preview-routes` 等更名。

替代方案：保留每個模組的本機實作作為預覽模式。每次改功能要改兩份，使用者選擇不採用。尚無後端的新功能範例可先寫暫時的本機實作，該功能後端完成時一併移除。

### 7. 系統入口與身分

- 入口以登記表列出產品（目前只有 SCADA）：每項為名稱、說明、路由前綴與是否可用。只有一項時，`/` 直接進入該產品（未登入先到登入頁）；登記兩項以上時 `/` 顯示入口清單。日後新增產品只需新增路由與登記一項，不改登入與既有路由。`/property` 預覽頁移除（2026-12-16 決定）。
- 身分與授權分開：`features/auth` 只負責身分（登入、登出、目前帳號、需換密碼；放在功能層讓操作紀錄等功能可取得目前操作者，2026-12-17 實作時調整），SCADA 的角色與授權由 SCADA 自己的權限與能力查詢（`/api/sessions/current`、`/api/capabilities`）取得，只在 `app/route-table.ts` 用於 SCADA 路由。工作階段過期由共用請求的 401 處理；即時連線中斷時每 10 秒重新查詢身分，以發現伺服器重啟後失效的工作階段。日後帳號密碼與其他產品（例如物業管理）共用時，只替換身分驗證的來源，SCADA 的權限判斷不變；其他產品的權限由該產品自行處理。登入頁文字不綁定 SCADA。
- 替代方案：把產品入口與權限合併在同一份角色資料。共用帳號時兩個產品的權限會互相牽動，不採用。

## Risks / Trade-offs

- [改接期間一部分讀伺服器、一部分讀瀏覽器，資料互相引用（例如設備引用頁面 id）] → 依上表順序，被引用者先改接；同一順序內的資料一起改接。改接後清除該模組的舊 localStorage 鍵。
- [同步 `load*` 改為非同步，組件需處理載入中] → 只在資料存取層與頁面層處理，以共用的載入與錯誤區塊組件呈現，不讓每個組件各寫一套。
- [OpenAPI 文件與實際回應不一致] → 文件由 Controller 與 DTO 產生；CI 比對產生的型別檔，未更新即失敗。
- [新增依賴增加封裝大小與供應鏈風險] → 只加入上表套件並鎖定版本，SCA 與授權清單納入 CI。

## Migration Plan

1. 加入套件、API 客戶端、錯誤處理、即時連線與路由，畫面行為不變（全部模組仍讀瀏覽器）。
2. 改接登入與軟體授權，驗證整套機制。
3. 依順序表逐模組改接，每個模組一筆可獨立驗證的提交。
4. 回退：還原前端版本即可；後端錯誤內容的變更不影響狀態碼。

## Resolved Questions

- `/property`（物業管理）預覽入口：移除（2026-12-16 使用者決定），保留日後增加入口的彈性，見決策 7。
