# api-architecture Specification

## Purpose

規範後端 API 以控制器為單位組織、回應契約一致，並由各模組自行註冊，讓新增與維護 API 時有統一的結構可循。

## Requirements

### Requirement: Controller-based API structure

SCADA HTTP API SHALL 使用 ASP.NET Core Controller-based Web API 作為模組端點的標準結構。每個 Controller SHALL 只處理 HTTP 邊界、模型繫結、回應格式及授權宣告，業務流程 SHALL 經由可測試的模組服務執行。

#### Scenario: Existing API remains callable after migration

- **WHEN** 前端以本規格「資源式路徑」規定的 URL 與 HTTP 方法呼叫已遷移的 API
- **THEN** 伺服器回傳與遷移前相容的成功資料、狀態碼及錯誤格式

### Requirement: Consistent API contracts

所有 API SHALL 依「資源式路徑」規則設計；既有不符規則的路徑 SHALL 一次改為資源式並移除舊路徑，前端與測試同一批更新。除改名與本規格要求的請求格式調整外，JSON 欄位名稱、驗證規則、授權需求及登入狀態行為 SHALL 保持不變。新增 API SHALL 依相同 Controller、DTO、Service 與授權分層規則實作。

#### Scenario: Frontend regression verification

- **WHEN** Web BDD 測試以新路徑呼叫登入、警報、圖控及可靠度 API
- **THEN** 測試通過，回傳資料、狀態碼與錯誤格式與改名前相同

#### Scenario: 舊路徑已移除

- **WHEN** 用戶端呼叫已改名的舊路徑，例如 `POST /api/auth/login` 或 `POST /api/alarms/{id}/acknowledge`
- **THEN** 伺服器回傳 404（舊路徑與新路徑的 URL 形狀重疊時可為 405），且不執行任何動作

### Requirement: API module registration

API SHALL 由 ASP.NET Core 的 Controller discovery 與明確的服務註冊組成。移除模組端點的 Minimal API 註冊前，對應 Controller、服務、授權及測試 SHALL 已完成。

#### Scenario: New module follows the standard

- **WHEN** 後續加入設備控制、排程或連動 API
- **THEN** 開發者可依既有 Controller 與 Service 分層加入端點，而不需建立另一套端點註冊模式

### Requirement: 資源式路徑

API 路徑 SHALL 只由資源名詞（集合用複數、kebab-case）與識別碼組成，SHALL NOT 出現動詞（例如 login、publish、acknowledge、takeover、import、control、preview、enable）。動作 SHALL 以 HTTP 方法表示：GET 讀取、POST 在集合下建立、PUT 整筆取代或設定子資源、PATCH 修改部分欄位（例如啟用狀態）、DELETE 刪除。無法以欄位表示的動作 SHALL 建模為可建立的子資源，例如登入為建立工作階段、控制為建立命令、確認為設定確認子資源、發布為建立版本。

#### Scenario: 確認警報

- **WHEN** 操作員確認一則警報
- **THEN** 前端呼叫 `PUT /api/alarms/{id}/acknowledgement`，成功回 204；重複確認同一則警報結果相同（冪等）

#### Scenario: 登入與登出

- **WHEN** 使用者以正確帳密呼叫 `POST /api/sessions`，之後呼叫 `DELETE /api/sessions/current`
- **THEN** 登入回 204 並設定工作階段 Cookie，`GET /api/sessions/current` 回傳帳號與權限；登出後同一 Cookie 呼叫受保護 API 回 401

#### Scenario: 停用排程

- **WHEN** 工程人員呼叫 `PATCH /api/control/schedules/{id}`，內容為 `{"enabled": false}`
- **THEN** 排程停用並回 200，回傳更新後的排程；稽核記錄停用

#### Scenario: 送出控制命令

- **WHEN** 操作員對可控制點位呼叫 `POST /api/points/{id}/commands`
- **THEN** 授權、衝突、寫入與稽核行為與改名前相同

### Requirement: 兩段式匯入

匯入 SHALL 先以 `POST` 建立匯入資源（狀態 `preview`），回傳匯入識別碼、每列檢查結果與錯誤列，不修改正式資料；再以 `PATCH` 將狀態改為 `applied` 套用。套用 SHALL 使用建立時檢查過的內容，正式資料在建立後已被他人修改時 SHALL 回 409 且不部分套用。未套用的匯入 SHALL 在 30 分鐘後失效，之後套用回 404。因匯入而移除發生中警報的條件時，SHALL 只在套用存檔後通知操作席該警報已復歸。

#### Scenario: 預覽後套用點位匯入

- **WHEN** 工程人員 `POST /api/equipment/point-table-imports` 上傳點表，確認結果後 `PATCH /api/equipment/point-table-imports/{id}` 內容 `{"status": "applied"}`
- **THEN** 建立時正式點位不變；套用後點位依點表建立，回傳狀態 `applied`

#### Scenario: 匯入已失效

- **WHEN** 建立匯入 30 分鐘後才套用
- **THEN** 回 404，正式資料不變，使用者需重新上傳

#### Scenario: 預覽會移除警報條件的點表

- **GIVEN** 某點位的警報正在發生
- **WHEN** 工程人員上傳取消該點位警報條件的點表，只查看預覽
- **THEN** 操作席不會收到復歸通知，警報仍為發生中；套用後才通知復歸

### Requirement: 狀態碼一致

API SHALL 依下列規則回傳狀態碼：建立成功 201（附 `Location`）或建立後不回內容時 204；讀取、修改成功 200 或 204；驗證錯誤 400；未登入 401；無權限 403；資源不存在 404；修訂號或狀態衝突 409。動作型子資源中，工作階段與確認建立成功 SHALL 回 201 或 204，不使用 200 表示建立。控制命令（`POST .../commands`）與預覽（`*-previews`）因回傳執行結果或檢查結果，SHALL 回 200 並附結果內容；控制命令維持改名前的行為。

#### Scenario: 修訂號衝突

- **WHEN** 兩位工程人員以相同修訂號先後 `PUT /api/equipment/{id}/points`
- **THEN** 第二個請求回 409，資料維持第一個請求的內容

### Requirement: 同一份設定只有一個寫入入口

點位的通訊位址、解碼、啟用與單點警報 SHALL 只由設備點位（`PUT /api/equipment/{id}/points`）、點表匯入、設備匯入與套用設定版本修改；多點警報 SHALL 只由警報群組修改。伺服器 SHALL NOT 提供繞過這些檢查的其他寫入 API。

#### Scenario: 呼叫已移除的 API

- **WHEN** 工程人員呼叫 `PATCH /api/points`、`PUT /api/points/{id}/binding`、`PUT /api/points/{id}/decoding` 或 `POST /api/alarm-rules`
- **THEN** 伺服器回 404 或 405，點位與警報設定不變

### Requirement: 檢查但不保存以預覽資源表示

「檢查但不保存」的功能 SHALL 以 POST 建立預覽資源表示（路徑以 `-previews` 結尾），回傳檢查結果與錯誤清單，SHALL NOT 修改任何保存的資料、點位額度或稽核以外的狀態。預覽與實際保存 SHALL 使用相同的驗證規則。

#### Scenario: 連動規則試算

- **WHEN** 工程人員呼叫 `POST /api/control/interlocks/{id}/evaluation-previews`，內容含未接上輸入的節點
- **THEN** 回傳與發布時相同的錯誤清單，規則的草稿與發布版本不變，也不送出控制

### Requirement: 查詢成本不隨歷史與設備數放大

監控畫面、背景工作與預設條件的清單 SHALL 不因讀值、警報、稽核或控制紀錄的歷史筆數增加而掃描整張資料表；讀取多台設備時，資料庫查詢次數 SHALL NOT 隨設備數增加。

#### Scenario: 監控總覽讀取各點位最新品質

- **WHEN** 案場有多個點位，伺服器彙總監控總覽
- **THEN** 使用採集服務保留的最新讀值，不查詢歷史讀值

#### Scenario: 多台設備一起讀取

- **WHEN** 讀取一台或多台設備的點位內容
- **THEN** 送到資料庫的查詢次數相同，每台設備只包含自己的點位

#### Scenario: 篩選很少符合的操作紀錄

- **WHEN** 操作紀錄依操作人、對象名稱或設備篩選，符合的只有很舊的一筆
- **THEN** 列出該筆，且不逐批翻完中間不相關的紀錄

### Requirement: 一次讀取全部設備點位

伺服器 SHALL 以 `GET /api/equipment/points` 回傳全部設備的點位內容，每台與 `GET /api/equipment/{id}/points` 相同，權限也相同。工程區載入設備 SHALL 使用此 API。

#### Scenario: 工程區開啟

- **WHEN** 工程人員開啟工程區，案場有多台設備
- **THEN** 畫面以一次請求取得全部設備的點位

#### Scenario: 未登入

- **WHEN** 未登入的用戶端呼叫此 API
- **THEN** 伺服器回傳 401

### Requirement: 一次讀取多個控制對象的摘要

伺服器 SHALL 以 `GET /api/control/targets?pointId=…&kind=…` 一次回傳多個點位的狀態摘要（最多 200 個），資料庫查詢次數 SHALL NOT 隨點位數增加；不存在或無權查看的點位 SHALL 不列入。畫面同時顯示多張控制卡片時 SHALL 合併成一次請求。

#### Scenario: 圖控側邊固定顯示多台設備

- **WHEN** 圖控頁同時顯示 25 台設備、共 50 個控制點位的卡片
- **THEN** 畫面以一次請求取得全部摘要，之後定時更新也是一次

#### Scenario: 包含無權查看的點位

- **WHEN** 使用者查詢的點位中有一個屬於無權查看的子系統
- **THEN** 只回傳可查看的點位，不透露另一個是否存在

### Requirement: 防止網頁注入

設備、電表、點位等由使用者輸入的文字在任何畫面 SHALL 只顯示為文字，不得成為網頁內容或程式。伺服器的所有回應 SHALL 帶內容安全政策，只允許執行本站的程式檔、不允許行內程式，並禁止其他網站嵌入。登入後的返回網址 SHALL 只接受站內路徑。

#### Scenario: 名稱含有網頁語法

- **WHEN** 電表名稱為 `<img src=x onerror=...>`，使用者滑過用量圓餅圖
- **THEN** 提示框照原文顯示名稱，不載入圖片也不執行程式

#### Scenario: 開啟任何畫面

- **WHEN** 瀏覽器開啟任何畫面網址
- **THEN** 回應的內容安全政策只允許本站的程式檔，並禁止其他網站嵌入

#### Scenario: 返回網址含控制字元

- **WHEN** 登入網址的返回位置是雙斜線、反斜線或夾帶控制字元的網址
- **THEN** 登入後進入預設頁，不導向其他網站
