# Proposal

## Why

前端範例已試用並確認，但資料全部存在瀏覽器（約 20 個 `*-store.ts`、IndexedDB 平面圖、示範讀值），登入只是示範角色，路由是手寫的 `switch`。後端各模組陸續完成後，需要一套共用的資料存取方式逐模組改接 API，而不是另起新專案重寫已驗證的畫面與 97 個純邏輯模組。2026-12-15 使用者決定在現有 `web/` 內改接，並採用業界常用套件。

## What Changes

- 建立資料存取層：各功能以自己定義的資料來源介面讀寫，組件不直接碰 localStorage 或 HTTP；以 TanStack Query 管理載入、錯誤、快取與重新讀取。
- 共用 API 客戶端：型別由後端在建置時輸出的 OpenAPI 文件產生；統一處理未登入、無權限、版本衝突、欄位驗證錯誤與通訊失敗。
- 後端 API 的驗證錯誤（400）附上欄位錯誤內容，狀態碼與既有成功回應不變。
- SignalR 客戶端：連線、斷線重連、畫面訂閱、快照收斂與警報事件，推送結果直接更新快取。
- 以 React Router 取代手寫路由與直接操作 `window.location`，集中「有未儲存變更時離開確認」。
- 正式登入：以真實帳號登入，依伺服器回傳的角色與授權顯示工程區、監控區與各操作；移除示範角色選擇。
- 依後端完成順序逐模組改接；模組接上後**移除**其 localStorage 實作、示範資料與「Preview」命名。尚無後端的新功能範例，仍可先用暫時的本機實作。
- 畫面與操作維持使用者確認過的樣子。

## Capabilities

### New Capabilities

- `frontend-data-access`：前端讀寫伺服器資料時使用者可觀察的行為：載入與錯誤呈現、未儲存變更、版本衝突、欄位錯誤對應、工作階段過期、即時更新與斷線恢復、深層網址。
- `api-error-responses`：API 驗證錯誤與衝突回應的內容格式，供前端對應到欄位與提示。

### Modified Capabilities

（無）

## Impact

- 前端：`web/src/app/`（入口、路由、登入）、各 `features/*/*-store.ts` 與使用它們的組件、`shared/` 新增 API、即時與路由模組；新增依賴 `@tanstack/react-query`、`react-router`、`@microsoft/signalr`、`openapi-fetch`，開發依賴 `openapi-typescript`、`msw`、`@testing-library/react`、`jsdom`；Vite 開發伺服器代理 `/api` 與 `/hubs` 到本機後端。
- 後端：加入 `Microsoft.AspNetCore.OpenApi` 與建置時輸出 OpenAPI 文件（不在正式環境公開端點）；`OperationResponse` 與各 Controller 的 400／409 回應內容；正式部署的前端路由 fallback（與 `split-scada-engineering-monitoring` 任務 1.3 合併）。
- 規格：依賴 `add-screen-realtime-updates`（畫面訂閱與警報事件）；各模組改接時程依 `add-site-floor-config`、`add-communication-connections`、`add-equipment-point-mapping` 等後端任務。
- 離線部署：新增套件隨前端建置封裝，授權聲明加入散布清單；SCA 檢查涵蓋新依賴。
