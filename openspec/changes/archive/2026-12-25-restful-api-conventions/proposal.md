# Proposal

## Why

後端約一百個 API 中有二十多個用動詞式路徑（`/login`、`/publish`、`/acknowledge`、`/lock/takeover`、`/import`、`/control`、`/preview`），同一類動作在不同模組寫法不一，前端與文件難以預測；使用者要求所有 API（既有與新增）一律採資源式 RESTful。另外瀏覽器實測發現登入稽核的帳號一律記成 `anonymous`、沒有來源與瀏覽器，也沒有登出與逾時紀錄，無法追查「誰在何時從哪裡登入並操作」。

## What Changes

- **BREAKING** 所有動詞式路徑改為「資源名詞＋HTTP 方法」，舊路徑直接移除（回 404），前端與 BDD 同一批改完。主要對照：
  - 登入、登出、目前權限 → `POST /api/sessions`、`DELETE /api/sessions/current`、`GET /api/sessions/current`；帳號、角色、能力 → `/api/accounts`、`/api/roles`、`/api/capabilities`。
  - 警報確認 → `PUT /api/alarms/{id}/acknowledgement`；即時與歷史合併為 `GET /api/alarms` 的篩選；警報規則 → `/api/alarm-rules`。
  - 控制命令 → `POST /api/points/{id}/commands`；點位批次啟用 → `PATCH /api/points`。
  - 排程啟用／停用 → `PATCH /api/control/schedules/{id}`；發布 → `POST /api/control/schedules/{id}/revisions`。
  - 設備編輯鎖接手 → `PUT /api/equipment/{id}/lock`（`takeover: true`）。
  - 授權匯入 → `PUT /api/licensing/license`。
- **BREAKING** 「檢查但不存」的預覽一律當成資源：`POST .../point-previews`、`POST /api/point-decoding-previews`、`POST /api/energy/demand/simulation-previews`；匯入改為先建立匯入（狀態 preview，回傳檢查結果），再以 `PATCH` 把狀態改為 applied 套用。
- 新增 API 慣例規格：路徑用複數名詞、不出現動詞、動作以子資源或狀態欄位表示，並規定各情況的狀態碼。
- 其他進行中 change 規格裡尚未實作的動詞式路徑一併改寫（設定版本還原、設備匯入、排程預覽、警報確認等）。
- 登入稽核：登入成功與失敗都記錄輸入的帳號、來源 IP、瀏覽器資訊（不記密碼）；另記錄登出與工作階段逾時。

## Capabilities

### New Capabilities

- `login-audit`：登入、登出與工作階段逾時的稽核內容（帳號、時間、來源 IP、瀏覽器、結果）與查閱。

### Modified Capabilities

- `api-architecture`：「Consistent API contracts」原本要求保留既有路徑，改為以資源式慣例為準並允許一次性改名；新增資源式路徑、預覽資源與匯入流程的規則。

## Impact

- 後端：`Modules/*/*Controller.cs` 的路由與部分請求格式（排程啟停、鎖接手、匯入兩段式）；匯入預覽需暫存於伺服器。登入稽核需擴充稽核資料表欄位（來源 IP、瀏覽器）並記錄登出與逾時。
- 前端：`web/src` 所有呼叫這些路徑的 API 用戶端。
- 測試：`web/tests/api/*.mjs` BDD、`tests/Test-Bootstrap.ps1` 的登入呼叫、相關單元測試。
- 規格：`add-config-versions`、`add-device-template-import`、`add-equipment-point-mapping`、`add-frontend-data-layer`、`add-schedule-targets-and-control-history`、`add-subsystem-graphics`、`split-scada-engineering-monitoring` 內提到的舊路徑。
- 不在範圍：SignalR 即時推送 `/hubs/realtime`（非 HTTP 資源 API）、`/api/health`。
