# Tasks

每項都同時改後端路由、前端 API 用戶端與 BDD，並以 `npm --prefix web run test:bdd`（全新 `scada_bdd_check`）通過、`dotnet build SCADA.slnx` 無錯誤為完成；另以 BDD 斷言舊路徑回 404。

## 1. 工作階段與帳號

- [x] 1.1 `/api/auth/*` 改為 `/api/sessions`、`/api/sessions/current`、`/api/sessions/current/password`、`/api/accounts`、`/api/roles`、`/api/capabilities`；更新 `web/src` 登入、權限、帳號與角色頁的呼叫、`tests/Test-Bootstrap.ps1` 與 `accounts.mjs`、`role-access.mjs`。BDD 驗證規格「登入與登出」與舊 `POST /api/auth/login` 回 404。

## 2. 警報

- [x] 2.1 `live`／`history` 合併為 `GET /api/alarms?state=`，`{id}/event` → `GET /api/alarms/{id}`，確認 → `PUT /api/alarms/{id}/acknowledgement`（重複確認仍 204），`rules` → `/api/alarm-rules`，`points` → `/api/alarm-source-points`；更新前端警報清單、歷史、確認與群組設定與 `alarms.mjs`、`equipment-points.mjs`。BDD 驗證規格「確認警報」含冪等。

## 3. 點位、控制與匯入

- [x] 3.1 控制 `POST /api/points/{id}/commands`、批次啟用 `PATCH /api/points`、解碼預覽 `POST /api/point-decoding-previews`、設備點位預覽 `POST /api/equipment/{id}/point-previews`；更新前端與 `equipment-control*.mjs`、`point-decoding.mjs`、`point-quota.mjs`。BDD 驗證規格「送出控制命令」「設備點位預覽」（預覽後資料不變）。
- [x] 3.2 點位匯入改兩段式：`POST /api/point-binding-imports` 回傳 `id`、`status: preview` 與檢查結果並暫存 30 分鐘；`PATCH /api/point-binding-imports/{id}` `{status:"applied"}` 套用，修訂號不同 409、過期 404。先寫單元測試（暫存到期、修訂號衝突），再改 `point-binding-import.mjs`、`protocol-binding-import.mjs` 驗證規格「預覽後套用點位匯入」「匯入已失效」。

## 4. 設備鎖、排程、能源、授權

- [x] 4.1 設備鎖接手改 `PUT /api/equipment/{id}/lock` `{takeover:true}`；更新 `EditLockNotice` 等前端與 `equipment-locks.mjs`，驗證接手、權限與舊路徑 404。
- [x] 4.2 排程啟停改 `PATCH /api/control/schedules/{id}` `{enabled}`、發布改 `POST .../revisions`（201）；更新前端排程頁與 `equipment-schedule.mjs`，驗證規格「停用排程」。
- [x] 4.3 需量試算 `POST /api/energy/demand/simulation-previews`、授權匯入 `PUT /api/licensing/license`；更新前端與 `demand-configuration.mjs`、`licensing.mjs`。

## 5. 登入稽核

- [x] 5.1 `scada_audit_events` 新增 `source_ip`、`user_agent`（遷移含中文註解）；中介層對所有受稽核操作填入，不採信 `X-Forwarded-For`；登入紀錄執行者為輸入的帳號。單元測試驗證 User-Agent 截斷 512 字、密碼不入紀錄；`audit.mjs` 驗證規格「成功登入」「密碼錯誤」。
- [x] 5.2 登出 `session.delete`、到期 `session.expire`（以到期時間記錄、掃描 30 秒）、撤銷 `session.revoke`（重設密碼、改角色、自行換密碼）、啟動時 `session.reset`。以 `TimeProvider` 假時鐘單元測試驗證「8 小時到期」寫入時間；BDD 驗證「主動登出」與重設密碼後的撤銷紀錄。
- [x] 5.3 稽核查詢 API 支援依時間、帳號、操作篩選並回傳來源 IP 與瀏覽器；前端顯示改由 `add-automation-rules` 任務 1.14 的「紀錄」頁登入類與設定變更類完成（2026-12-23 使用者決定，後端查詢已於 071ed53 完成）。BDD 與瀏覽器驗證規格「追查某次登入」。

## 6. 規格同步與收尾

- [x] 6.1 改寫進行中 change 內的舊路徑（`add-config-versions`、`add-device-template-import`、`add-equipment-point-mapping`、`add-frontend-data-layer`、`add-schedule-targets-and-control-history`、`add-subsystem-graphics`、`split-scada-engineering-monitoring`），依 design 對照表；執行 `openspec validate --all --strict` 通過。
- [x] 6.2 全域搜尋確認 `web/src`、`web/tests`、`tests/`、`src/` 沒有舊路徑字串；執行 web 的 lint、typecheck、test、format:check、build、test:bdd 與 `dotnet build SCADA.slnx`、`dotnet test` 全數通過；在瀏覽器以模擬從站走一次登入、設備點位編輯、控制、警報確認、登出，確認畫面行為不變。（2026-12-23 結果：dotnet build 0 警告、dotnet test 86 通過、web lint／typecheck／test 871／format／build 通過、BDD 63 PASS；瀏覽器以模擬從站驗證登入、初始密碼稍後再換、登出、密碼錯誤、紀錄頁登入與設定變更類、390 寬無橫向捲軸、設備點位編輯、卡片控制寫入線圈 00001。警報確認前端仍為示範資料未接後端，以 BDD 驗證；操作員看不到登入類以 Vitest 驗證。）
