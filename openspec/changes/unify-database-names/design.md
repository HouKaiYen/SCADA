## Context

動機見 proposal.md。影響做法的現況：

- 設定存檔（`scada_config_versions.content`）以資料表名稱為 JSON 的鍵、以欄位名稱為資料列的鍵。只改資料表而不轉換內容時，`ConfigSnapshot.IncompatibleAsync` 會判定舊存檔不相容；`Replace` 會略過找不到的資料表。
- 專案檔（ZIP）的 `content.json` 是同樣的內容；`camera-passwords.json` 的加密綁定 `content.json` 原始位元組的 SHA-256。
- 變更通知的觸發程序掛在資料表上，`scada_equipment_interlock_rules` 另以 `UPDATE OF` 指定欄位。PostgreSQL 改名時觸發程序、外鍵與索引會跟著資料表，不需重建。
- 資料庫遷移在軟體啟動時自動執行。

## Goals / Non-Goals

**Goals:** 名稱一次統一；資料、存檔與舊專案檔都能用；之後由測試防止再出現例外。

**Non-Goals:** 不改 C# 類別與屬性名稱、API 網址、前端名稱，也不調整資料型別、索引內容或資料表結構。`/api/acquisition`、`Interlock`／`automation` 與 `Target` 的命名另案處理。

## Decisions

### 1. 名稱對照

資料表：

| 原名 | 新名 |
|---|---|
| `alarm_reactions` | `scada_alarm_reactions` |
| `alarm_reaction_revision` | `scada_alarm_reaction_revision` |
| `site_configuration` | `scada_site_configuration` |
| `site_internal_networks` | `scada_site_internal_networks` |
| `site_pages` | `scada_site_pages` |
| `site_plans` | `scada_site_plans` |
| `site_subsystems` | `scada_site_subsystems` |
| `site_subsystem_pages` | `scada_site_subsystem_pages` |

欄位（資料表名稱不變），一律由大小寫混合改為小寫加底線：

| 資料表 | 欄位 |
|---|---|
| `scada_audit_events` | `id`、`actor`、`occurred_at`、`operation`、`source_ip`、`status_code`、`summary`、`target`、`target_name`、`user_agent` |
| `scada_equipment_control_audit` | `id`、`accepted_at`、`actor`、`detail`、`executed_at`、`feedback`、`observed_value`、`outcome`、`overridden_by_id`、`point_id`、`reason`、`schedule_id`、`source`、`source_name`、`target_kind`、`value` |
| `scada_automation_settings` | `id`、`paused`、`updated_at`、`updated_by` |
| `scada_equipment_interlock_rules` | `id`、`definition_json`、`draft_json`、`enabled`、`last_triggered_at`、`name`、`paused_reason`、`revision`、`run_version`、`runtime_state_json` |
| `scada_equipment_schedule_runs` | `schedule_id`、`point_id`、`kind`、`scheduled_at`、`command_id`、`outcome` |
| `scada_managed_schedules` | `id`、`draft`、`effective_at`、`enabled`、`published`、`revision` |

主鍵、索引與外鍵：Entity Framework 自動命名的項目全部明確指定名稱，沿用專案現有寫法，名稱不含 `scada_`：主鍵 `pk_<資料表>`、索引 `ix_<資料表>_<用途>`、唯一索引 `ux_<資料表>_<用途>`、外鍵 `fk_<資料表>_<對象>`，長度不超過 63 個字元，避免被截斷。共四類：

- 主鍵 17 個：`roles`、`bacnet_devices`、`bacnet_points`、`point_decoding`、`modbus_connections`、`modbus_devices`、`modbus_points`、`alarm_events`、`alarm_rules`、`alarm_sources`、`audit_events`、`equipment_control_audit`、`automation_settings`、`equipment_interlock_rules`、`equipment_schedule_runs`、`managed_schedules`、`reliability_bindings`。
- 替代鍵 1 個：`modbus_connections`（`ak_<資料表>_<欄位>`）。
- 索引 14 個：`accounts`、`modbus_connections`、`modbus_devices`、`alarm_events`（4 個）、`alarm_sources`、`audit_events`、`equipment_control_audit`（4 個）、`points`。
- 外鍵 15 個：`accounts`、`role_equipment_exceptions`（2 個）、`role_equipment_exception_actions`、`role_subsystem_grants`、`role_switches`、`bacnet_devices`、`bacnet_points`、`point_decoding`、`modbus_devices`（2 個）、`modbus_points`、`alarm_events`、`alarm_sources`（2 個）。

已明確指定且為小寫的名稱（包含 `_pkey`、`_fkey`、`_check` 結尾者）不變。

非空條件：PostgreSQL 18 起會以「資料表_欄位_not_null」自動命名，改名時不會跟著變。改名的資料表與欄位所屬的非空條件一併改成新名稱；較舊的 PostgreSQL 沒有這類名稱，略過即可。

JSON 欄位（例如 `definition_json`）裡面的內容是程式資料，不轉換。

### 2. 以改名完成，不重建資料表

遷移只使用改名操作，不複製資料，資料量大時也很快。主鍵、索引與外鍵依第 1 點改名。EF 若產生先刪後建的操作，改寫為 `ALTER … RENAME`，避免重建索引與重新檢查外鍵。`Down` 反向還原名稱與存檔內容。

替代方案：以檢視表保留舊名稱。沒有已知的外部使用者，會留下兩套名稱，不採用。

### 3. 同一筆遷移轉換既有存檔

遷移以同一份對照轉換 `scada_config_versions.content` 的資料表鍵，以及上述資料表中資料列的欄位鍵；只轉換最上層欄位，不進入 JSON 欄位內部。`camera_passwords` 的鍵沒有使用改名的資料表，不變。

`structure`（結構版號）保留原值：還原時本來就會對結構不同的存檔檢查內容是否能套用，轉換後的內容可通過。轉換與改名在同一筆交易，失敗時全部不變。

### 4. 匯入舊專案檔時轉換

新匯出的專案檔格式版號由 1 改為 2；讀取接受 1 與 2，格式 1 才轉換。順序固定為：先用原始內容核對檢查碼與解開攝影機密碼所需的雜湊，再轉換名稱，最後做既有的內容檢查。`Contents.ContentHash` 保持原始內容的雜湊，舊密碼才解得開。

對照放在 `ConfigVersions` 模組內供匯入使用；遷移內另有自己的固定對照，因為遷移寫成後不可隨程式改變。以測試確認兩者結果相同。

替代方案：拒絕舊專案檔。專案檔是目前唯一能搬移設定的方式，不採用。

### 5. 以模型檢查名稱

單元測試從資料模型檢查全部資料表、欄位、主鍵、替代鍵、索引、外鍵與檢查條件的名稱，並確認都有明確指定、不是由 EF 產生，不需資料庫，一般測試與 CI 都會執行。遷移後另以 PostgreSQL 系統目錄檢查實際名稱，涵蓋模型以外的物件。

`__EFMigrationsHistory` 是 EF 記錄更新進度的內部資料表，維持預設名稱：EF 啟動時先讀它判斷資料庫版本，改名會讓既有主機被誤認為空資料庫而更新失敗，欄位改名還需使用不受支援的內部 API。

### 6. 分工

後端與遷移必須一起才能建置與執行，由一個 Agent 完成；`web/tests/api` 的 SQL 只依賴上面的對照表，由另一個 Agent 同時修改。兩者檔案不重疊，合併後才執行 API 行為測試，再由第三個 Agent 獨立審查。

## Risks / Trade-offs

- [外鍵或索引被刪除後重建] → 測試比對遷移前後的物件識別碼（oid），確認是改名而非重建。
- [SQL 字串中的舊名稱編譯時不會發現] → 完成後搜尋 `src`、`tests`、`web/tests`、`tools` 與 `docs`，並執行全部需要資料庫的測試。
- [舊階段的遷移測試被一併改名] → `*MigrationPostgresTests` 在遷移前準備資料的 SQL 須維持舊名稱，只有遷移到最新版之後的查詢使用新名稱。既有遷移檔一律不修改。
- [存檔漏轉換，還原時設定不完整] → 測試以遷移前的資料庫建立存檔，遷移後修改設定再還原，逐表比對。
- [更新後無法直接換回舊版軟體] → 更新前先備份資料庫；安裝程式的更新流程（`add-windows-installer`）已規劃自動備份。
- [更新時資料表短暫鎖定] → 遷移在各背景服務啟動前執行，只有改名與少量存檔更新。

## Migration Plan

1. 在可清空的測試資料庫驗證遷移、`Down` 與還原。
2. 使用者的試用資料庫 `scada_browser_check` 不由 Agent 更新；使用者以新版啟動時自動更新，啟動前先備份。
3. 需要退回時還原備份，或以 `Down` 還原名稱後使用舊版軟體。
