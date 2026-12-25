# Tasks

## 1. 基礎建設

- [x] 1.1 加入 `@tanstack/react-query`、`react-router`、`@microsoft/signalr`、`openapi-fetch` 與開發依賴 `openapi-typescript`、`msw`、`@testing-library/react`、`jsdom`；新增 `vite.config.ts` 代理 `/api`、`/hubs`（含 WebSocket）；授權聲明加入散布清單（`react-router` 已隨任務 1.5 先行加入，2026-12-17 使用者決定先解決切換頁面時整頁重新載入的閃爍；正式建置目前不含預覽畫面，授權聲明與其餘套件一併於本任務處理）。以 `npm --prefix web run lint`、`typecheck`、`test`、`build` 驗證，並確認 CI 的 SCA 涵蓋新依賴。
- [x] 1.2 後端加入 `Microsoft.AspNetCore.OpenApi`，建置時輸出 OpenAPI 文件（正式環境不公開端點）；前端 `npm run api:types` 產生 `shared/api/schema.d.ts`，CI 比對產生結果未更新即失敗。以 `dotnet build SCADA.slnx` 與 CI 驗證。
- [x] 1.3 後端 400 改回傳 `ValidationProblem`、409 回傳帶 `code` 的 ProblemDetails（`OperationResponse` 與共用輔助），狀態碼不變。擴充 `web/tests/api/` 驗證規格 `api-error-responses` 情境，並執行既有 `test:bdd` 確認不受影響。（2026-12-17：共用回應與案場配置、設備、設備點位已改；以案場配置頁面名稱重複、子系統頁面仍有設備（空字串鍵）、修訂號衝突與設備點位錯誤驗證。「整體規則錯誤」的排程情境與「刪除使用中的模組」情境，於排程（3.7）與通訊（3.2）改接時驗證。）
- [x] 1.4 `shared/api`：`client.ts`（Cookie、401 導向登入並帶回原網址、403／409／400／網路錯誤分類）與 `errors.ts`（欄位路徑對應）；共用 `LoadingBlock`、`LoadError`、`FormErrors`（頂端列出全部問題並可跳到欄位）、衝突提示。以 Vitest＋msw 驗證各錯誤分類與欄位對應。
- [x] 1.5 路由改為 React Router 資料路由：路由表涵蓋現有全部網址與查詢參數，工程區與監控區版型與權限檢查（暫以示範角色判斷，任務 2.1 改為能力查詢），16 處 `window.location`／`pushState` 改用路由導覽，離開確認改用 `useBlocker` 與 `beforeunload`。以 Vitest 驗證路由表與權限導向，在瀏覽器驗證深層網址、重新整理、上一頁與未儲存確認。
- [x] 1.6 正式部署 fallback 改為前端路由前綴（併入 `split-scada-engineering-monitoring` 任務 1.3），驗證正式建置可直接開啟與重新整理兩區的深層網址，`/api` 與 `/hubs` 不受影響。（2026-12-25 核對：`Program.cs` 的畫面網址 fallback，`web/tests/api/client-pages.mjs`。）
- [x] 1.7 `shared/realtime`：單一 SignalR 連線、自動重連與導覽列連線狀態，`useScreen` 訂閱與快照收斂（以 `version` 比較），重連後使畫面快照失效重讀；後端新事件完成前接既有 `SubscribePage`。以 Vitest 驗證收斂規則與重連，在瀏覽器以中斷後端驗證規格「短暫斷線」。（2026-12-17：瀏覽器驗證中斷後端時導覽列顯示「連線中斷，重新連線中」、恢復後消失；「恢復後燈具狀態與伺服器一致」待監控讀值改接（3.5）時驗證。）

## 2. 試行：登入與軟體授權（後端已存在）

- [x] 2.1 正式登入：帳號密碼登入、能力查詢決定工作區與可用操作、需換密碼時先進入換密碼、登出；移除示範角色選擇與 `scada-preview-role`。身分（`features/auth`）與 SCADA 授權分開，入口改為產品登記表（目前只有 SCADA，`/` 直接進入），移除 `/property` 預覽頁（design 決策 7）。以 Vitest 驗證登記一項時直接進入、兩項時顯示清單。以 msw 測試與瀏覽器驗證規格「登入與權限」情境。（2026-12-17：瀏覽器驗證首頁直接進登入、初始密碼先換密碼、操作員無工程區入口且直接輸入網址顯示無權限、工作階段過期回登入頁並於登入後返回原網址；「停止命令沒有送出」待控制改接後端時驗證。）
- [x] 2.2 軟體授權頁改接 `/api/licensing`，移除 `license-store.ts` 的瀏覽器保存與假主機識別碼。在瀏覽器以有效與無效授權檔驗證。（2026-12-17：以真後端與專用資料庫在瀏覽器驗證，無效授權檔顯示一致錯誤、有效授權檔啟用額度 250，重新整理後仍為已授權；已使用點位數待 3.3 改由伺服器提供。）

## 3. 依後端完成順序改接（每項一筆提交，同時移除本機實作、示範資料與 Preview 命名）

- [x] 3.1 案場配置：頁面、平面圖、子系統啟用與順序（`add-site-floor-config` 任務 3.3、3.4、4.3）。（2026-12-17：以真後端在瀏覽器驗證空白配置提示、批次新增與上傳平面圖並套用全部頁面、儲存後重新整理仍在、兩個工作階段同時修改時後者收到衝突提示且保留修改、重新讀取後顯示前者內容、圖控導覽只列配置頁面並預設最下方、改名後顯示新名稱；舊預覽資料於載入時清除。點位總表頁面（`kind`）後端屬 `add-point-board-pages` 2.1、2.2，完成前前端不提供新增。）
- [ ] 3.2 通訊：連線、模組、位址、BACnet 設備與設備匯入（`add-communication-connections` 4.4、`add-device-template-import` 4.1）。（2026-12-17 進度：Modbus 連線、模組、位址已改接，設備與點位暫時仍存瀏覽器並引用伺服器的位址識別碼，通訊資料不再預設示範資料；BACnet 設備與設備匯入的後端尚未完成，仍存瀏覽器。）（2026-12-25 核對：程式已完成，尚缺瀏覽器驗收（設備匯入，見 add-device-template-import 4.1；BACnet 匯入顯示尚未支援）；通訊與 BACnet 設定已改接伺服器。）
- [ ] 3.3 設備與點位：設備、點位（編輯立即生效）、預覽讀值、歷史儲存設定（`add-equipment-point-mapping` 6.2、`add-energy-meter-insights` 3.1 的相關部分）。（2026-12-17 進度：設備與點位的載入、修改立即同步、能源設備無頁面與解碼、控制、警報規則的後端已完成，前端已接上並移除示範資料；錯誤就近顯示已完成（2026-12-17：伺服器拒絕的點位內容保留在畫面並標在點位列與編輯區，409 保留修改並提供重新讀取，頂端列出全部問題；頂端項目點選跳到該點位尚未做）；待補：完整操作的瀏覽器驗證。）（2026-12-25 核對：程式已完成，尚缺瀏覽器驗收。）
- [x] 3.4 帳號與角色（`add-scada-role-permissions` 1.2）。（2026-12-25 核對：add-scada-role-permissions 1.2；`account-source.test.ts`、`web/tests/api/accounts.mjs`。）
- [ ] 3.5 圖控版面、照明、攝影機、電梯、點位總表與監控讀值（`add-subsystem-graphics` 2.4、3.5、4.2，`add-point-board-pages` 3.1–3.3，`add-screen-realtime-updates` 3.1）。（2026-12-25 核對：程式已完成，尚缺瀏覽器驗收（add-subsystem-graphics 3.5、4.2，add-screen-realtime-updates 3.1）；另外電梯卡片與車廂監視器沒有前端測試。）
- [ ] 3.6 警報：群組、即時與歷史、確認、警報事件與自動跳頁（`add-screen-realtime-updates` 3.2）；反應設定見 `share-alarm-reactions`。（2026-12-25 核對：程式已完成，尚缺實際聽到警報聲停止的驗收（add-screen-realtime-updates 3.2）。）
- [x] 3.7 排程、連動、控制紀錄與操作紀錄（`add-schedule-targets-and-control-history` 4.1、`add-automation-rules` 4.1）。（2026-12-25 核對：add-schedule-targets-and-control-history 4.1、add-automation-rules 4.1；`schedule-api.test.ts`、`rule-api.test.ts`、`audit-source.test.ts`。）
- [x] 3.8 能源與可靠度（`add-energy-meter-insights` 3.1、`add-energy-analysis` 4.1、`build-scada-v1` 5.x）。（2026-12-25 核對：add-energy-meter-insights 3.1、add-energy-analysis 4.1、build-scada-v1 5.x；`energy-store.test.ts`、`EnergyAnalysis.test.tsx`、`reliability-source.test.ts`。）
  - 可靠度部分已改接（2026-12-24）：設定與累計時數改由 `/api/reliability` 提供，移除瀏覽器保存與示範時數，舊資料不搬移；尚待在瀏覽器驗證。能源部分未改接。

每項驗收：該模組不再讀寫 localStorage（使用者偏好除外）、規格 `frontend-data-access` 的載入、衝突、欄位錯誤情境在該模組成立、畫面與操作和改接前相同；執行 web 的 lint、typecheck、test、format、build、test:bdd。

## 4. 收尾

- [ ] 4.1 移除剩餘的 `Preview` 命名與示範資料（`PreviewApp`、`preview-routes`、`demo*`），清除舊的 `scada-preview-*` 瀏覽器鍵；確認只剩使用者偏好留在瀏覽器。（2026-12-25 核對：命名已清理；不自動清除瀏覽器裡的 `scada-preview-*` 舊資料，使用者要求保留舊的連動設定；仍缺對講機平面圖的伺服器資料來源，`IntercomFloorPlan` 還是示範分機。）
- [ ] 4.2 執行 web 的 lint、typecheck、test、format、build、test:bdd 與 `dotnet build SCADA.slnx`、`dotnet test`、`openspec validate --all --strict`，全數通過。（2026-12-25 核對：本次未跑 test:bdd 與 dotnet，未勾。）

## Workflow follow-up

- 第 3 節各項依對應後端任務完成後進行；1.7 的新事件依賴 `add-screen-realtime-updates`。
- 第 3 節各模組改接，須等 `standardize-codebase-architecture` 第 3 組把該功能搬到新結構後再開始，新程式放在 `features/<x>/api/`；第 1、2 節的共用部分不受影響（2026-12-16 決定先整理結構）。
- `/property` 預覽入口已決定移除，入口改為可登記的清單（design 決策 7）。
