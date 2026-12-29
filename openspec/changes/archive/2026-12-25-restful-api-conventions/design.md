# Design

## Context

- 後端 API 全部是 Controller（`openspec/specs/api-architecture`），路由寫在各模組 `*Controller.cs` 的 `[Route]`／`[HttpXxx]`。前端只有本儲存庫的 `web/src` 在用，尚未上線，沒有外部用戶端，因此可一次改名、不留相容路徑（使用者已選「直接移除」）。
- 稽核由 `AuditMiddleware` 依端點上的 `[AuditedOperation]` 寫入 `scada_audit_events`（時間、執行者、操作、對象、狀態碼）。執行者取 `context.User.Identity.Name`，登入請求當下尚未登入，所以永遠是 `anonymous`；沒有來源 IP 與瀏覽器欄位。
- 工作階段：Cookie 驗證，固定 8 小時不滑動（`AccountSessions.Lifetime`），伺服器端以記憶體 `MemoryCache` 記錄有效的工作階段 ID；重啟後全部失效。
- 控制命令另有 `scada_equipment_control_audit`，不在本次調整範圍，只改路徑。

## Goals / Non-Goals

**Goals:**
- 所有 HTTP API 改為資源式路徑，前端、BDD、啟動腳本同一批改完，舊路徑回 404（與新路徑 URL 形狀重疊時為 405）。
- 預覽與匯入改為資源；匯入兩段式（建立預覽 → PATCH 套用）。
- 登入、登出、逾時的稽核帶帳號、來源 IP、瀏覽器。
- 進行中 change 規格裡的舊路徑一併改寫，避免之後照舊規格做出動詞路徑。

**Non-Goals:**
- SignalR `/hubs/realtime`、`/api/health` 不改。
- 不改 JSON 欄位名稱與驗證規則（除下表註明的請求格式）。
- 不做 API 版本號（`/v1`）——沒有外部用戶端，YAGNI。
- 控制稽核表結構不改。

## Decisions

### 1. 路徑對照表

| 舊 | 新 | 備註 |
|---|---|---|
| `POST /api/auth/login` | `POST /api/sessions` | 204 + Cookie |
| `POST /api/auth/logout` | `DELETE /api/sessions/current` | 204 |
| `GET /api/auth/permissions` | `GET /api/sessions/current` | 內容不變 |
| `POST /api/auth/initial-password` | `PUT /api/sessions/current/password` | 更換初始管理員密碼；仍限本機，行為與改名前相同 |
| `GET/POST /api/auth/accounts` | `GET/POST /api/accounts` | |
| `PUT /api/auth/accounts/{username}/role` | `PUT /api/accounts/{username}/role` | |
| `/api/auth/roles`、`/api/auth/roles/{id}` | `/api/roles`、`/api/roles/{id}` | |
| `GET /api/auth/capabilities` | `GET /api/capabilities` | |
| `GET /api/alarms/live` | `GET /api/alarms?state=active` | 內容不變。即時與歷史本來回傳形狀相同（警報項目陣列），以 `state` 選擇查詢：`active` 為未復歸或未確認，忽略其他篩選；省略或 `all` 為歷史；其他值回 400 |
| `GET /api/alarms/history?...` | `GET /api/alarms?...`（預設 `state=all`） | 篩選參數不變 |
| `GET /api/alarms/{id}/event` | `GET /api/alarms/{id}` | |
| `POST /api/alarms/{id}/acknowledge` | `PUT /api/alarms/{id}/acknowledgement` | 冪等，204 |
| `POST /api/alarms/rules` | `POST /api/alarm-rules` | |
| `GET /api/alarms/points` | `GET /api/alarm-source-points` | 可選為警報來源的點位清單 |
| `POST /api/points/{id}/control` | `POST /api/points/{id}/commands` | 內容與結果不變 |
| `POST /api/points/activation` | `PATCH /api/points` | 內容 `{pointIds, enabled}` 不變 |
| `POST /api/points/decoding/preview` | `POST /api/point-decoding-previews` | |
| `POST /api/points/binding-import/preview` | `POST /api/point-binding-imports` | 回傳 `id`、`status: preview`、檢查結果 |
| `POST /api/points/binding-import/publish` | `PATCH /api/point-binding-imports/{id}` | `{status: "applied"}` |
| `POST /api/equipment/{id}/points/preview` | `POST /api/equipment/{id}/point-previews` | |
| `POST /api/equipment/{id}/lock/takeover` | `PUT /api/equipment/{id}/lock` 內容 `{takeover: true}` | 一般取得鎖仍 `PUT` 空內容或 `{takeover:false}` |
| `POST /api/control/schedules/{id}/enable`、`/disable` | `PATCH /api/control/schedules/{id}` `{enabled}` | 200 回傳排程 |
| `POST /api/control/schedules/{id}/publish` | `POST /api/control/schedules/{id}/revisions` | 201；草稿 `PUT .../draft` 不變 |
| `POST /api/energy/demand/simulation` | `POST /api/energy/demand/simulation-previews` | 不保存的試算；保存仍 `POST .../simulation/runs` |

| `POST /api/licensing/import` | `PUT /api/licensing/license` | |

需量路徑之後由 `add-energy-meter-insights` 改為 `/api/energy/demand-shedding/*`。

其餘已是名詞的路徑（`/api/acquisition/...`、`/api/graphics/...`、`/api/site/...`、`/api/screens/{screen}/snapshot`、`/api/points/{id}/latest`、`/api/simulator/{address}` 等）不變。

進行中 change 尚未實作的路徑同步改寫：`POST /api/config/versions/{id}/restore` → `POST /api/config/restorations`（`{versionId}`）；`POST /api/acquisition/device-import` → `POST /api/acquisition/device-imports` + `PATCH .../{id}`；`POST /api/devices/{id}/points/preview` → `POST /api/devices/{id}/point-previews`；`GET /api/control/schedules/{id}/preview?days=7` → `GET /api/control/schedules/{id}/occurrences?days=7`。

替代方案：在原本的 PUT 加 `?dryRun=true`。使用者選了「預覽當成資源」，同一路徑不會有兩種行為。

### 2. 匯入暫存

匯入預覽暫存在伺服器記憶體（`IMemoryCache`，30 分鐘絕對到期），以匯入 ID 為鍵，存檢查過的內容與建立時讀到的正式資料修訂號。套用時比對修訂號，不同回 409。

點位綁定匯入的「修訂號」就是每列的 `expectedAddress`（建立時讀到的正式位址）：原本的發布就是重新送檔並逐列比對現況，套用時以暫存內容做同一套驗證，任一列與現況不符（位址被改、位址被占用、點位消失）就整批 409、不部分套用，且暫存保留可在資料還原後重試。已套用的匯入再套用回 409（狀態衝突，非 404），匯入資源保留到原 30 分鐘到期。非 `applied` 的狀態值回 400。不存資料庫：單機安裝、預覽是短暫的，重啟後重新上傳即可（YAGNI）；之後若需要多機或長時間保留再改資料表。

### 3. 登入稽核

- `scada_audit_events` 新增 `SourceIp`（文字，最多 45 字元，可空）與 `UserAgent`（最多 512 字元，可空）兩欄（含中文註解）；`AuditMiddleware` 對所有受稽核操作都填來源 IP（`HttpContext.Connection.RemoteIpAddress`）與 User-Agent，不採信 `X-Forwarded-For`。
- 登入請求的執行者：由登入端點在 `HttpContext.Items` 放入輸入的帳號，中介層優先使用；不記密碼。
- 新增操作代碼：`session.create`（登入）、`session.delete`（登出）、`session.expire`（逾時）、`session.revoke`（撤銷，對象註明原因）、`session.reset`（伺服器重啟）。
- 逾時：`AccountSessions` 改以自己的字典保存工作階段（帳號、IP、User-Agent、到期時間），由背景服務 `SessionLifecycleWorker` 每 30 秒（`PeriodicTimer` + `TimeProvider`）呼叫 `SweepAsync`，移除到期項目並寫入 `session.expire`，時間用項目的到期時間，延遲最多約 30 秒，符合「最多 1 分鐘」。不用 `MemoryCache` 的 `PostEvictionCallback`：它只在快取被存取時才清理過期項目，沒有請求時不會寫入；自行掃描也讓單元測試能用假時鐘。伺服器自身寫入稽核透過小型介面 `IAuditLog`（以 `IServiceScopeFactory` 取得資料庫連線）。
- 撤銷：目前唯一使工作階段失效的伺服器端路徑，是驗證 Cookie 時發現帳號已移除或初始密碼已更換（`OnValidatePrincipal`），此處寫入 `session.revoke`，對象註明原因（account-removed、initial-password-changed）。系統目前沒有管理員重設他人密碼、變更角色使工作階段失效的功能（角色變更是下次請求時重新套用角色），日後新增時呼叫同一個撤銷方法即可。
- 重啟：服務啟動時寫一筆 `session.reset`，因記憶體中的工作階段已全部失效。

### 4. 實作順序

先改後端單一模組並同步改前端與 BDD，每個模組一筆提交，保證每筆都能建置並通過 BDD；登入稽核獨立一筆。最後全域搜尋舊路徑字串確認沒有殘留。

## Risks / Trade-offs

- 一次改名範圍大 → 依模組分批，每批跑完整 BDD；`Test-Bootstrap.ps1` 的登入呼叫一起改。
- 瀏覽器分頁仍開著舊版前端時呼叫舊路徑會 404 → 尚未上線，可接受；部署說明註明更新後重新整理。
- 匯入暫存在記憶體，伺服器重啟中途會失效 → 回 404 提示重新上傳。
- User-Agent 可被偽造 → 只作輔助辨識，主要依據仍是帳號與來源 IP。
