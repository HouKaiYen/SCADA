# Design

## Context

現有後端（實作與規格）與本設計的關係：

| 項目 | 現況 | 本設計 |
|---|---|---|
| 設備 | `Device` 即站號（連線＋Unit ID），點位屬於 Device；圖控設備標記、`manual-control` 授權以 Device 為資源 | Device 改作通訊模組（`add-communication-connections`），新增 Equipment 代表實體設備 |
| 點位 | 原始點（非計算點）綁 `ModbusPoint`；衍生點以 `PointDecodingRule` 引用原始點（`RegisterBit`、`CodeMap`、`Registers`、`DiscreteInputs`），計算點不計額度 | 設備點位一律為衍生點，引用原始點；新增直接位元模式與 `Invert` |
| 點位額度 | 啟用的非計算點計數 | 原始點在分配時啟用並檢查額度 |
| 控制 | appsettings：`Writable`、`ManualRoles`、`ManualActions`、`FeedbackPointId`、`FeedbackTimeoutMs`；NModbus 只用 `WriteSingleCoil`／`WriteSingleRegister`，寫入原始值 | 控制設定入庫；寫入依解碼編碼；新增 `WriteMultipleRegisters` |
| 警報 | `AlarmRule`（名稱、類別、優先級 1–5、頁面）＋`AlarmSource`（點位、`ActiveValue` 相等觸發） | 點位警報產生規則；來源新增條件類型與門檻；等級 1／3／5 |
| 角色 | `equipment-point-roles` 規格（角色、角色目錄、配對）尚未實作（`add-equipment-point-roles` 0/17） | 移除，改直接設定 |

前端雛形已在 `web/src/features/equipment/` 完成畫面（設備步驟、位址挑選器、點位編輯、解碼、反向、讀寫與實際值、圖示浮動視窗、警報、預覽真實讀值、位址檢查），規則以 Vitest 驗證；`shared/floor-plan` 新增 `DeviceCard` 數值列與 `SetpointInput`。

## Goals / Non-Goals

**Goals:**
- 介面維持雛形不變，資料改由後端提供；通訊以既有 NModbus 驅動能正常執行為基本要求。
- 盡量沿用採集、解碼、點位 ID、換址、額度、警報、控制入口與稽核等既有流程。

**Non-Goals:**
- BACnet 物件分配、AO 步距與上下限、批次讀取最佳化。

## Decisions

### 1. Equipment 與設備點位

- 設備存於 `scada_equipment`，設備點位為 `scada_points` 的計算點（`IsCalculated = true`，不計額度），`Point.DeviceId` 指向其主要來源所屬的模組 Device，既有以 DeviceId 查詢點位的程式不需改寫。設備相關設定存於 `scada_equipment_points` 及其子表，欄位與約束見決策 1a。
- 解碼沿用 `scada_point_decoding`：數值→`Registers`、暫存器位元→`RegisterBit`、代碼→`CodeMap`；新增 `Direct` 模式（單一位元來源直接輸出）；`Direct` 與 `RegisterBit` 新增 `Invert`。來源位址（含小數位、放大倍率來源）改存 `scada_point_decoding_sources`（見決策 1a），`definition` 只保留其餘參數。
- 多位元組合：新增 `BitCombo` 模式，來源依序為位元 1…位元 n（2 ≤ n ≤ 8）的位元原始點，輸出值為 `Σ 位元k × 2^(n−k)`（位元 1 為最高位；n＝2 時 10→2、01→1、00→0、11→3，與原雙位元組合相同），任一來源品質無效時輸出不可判定；輸出值不在狀態代碼中時亦為不可判定，並保留原始組合供顯示。監控快照與即時推送在每筆讀值帶可空的 `bits`（組合位元字串），僅在來源皆可讀而組合未定義時有值；`bits` 不寫入取樣表，快照由來源最新取樣推得。組合位元或來源品質改變但值與品質不變時仍記一筆取樣，讓版本前進。
- 數值：資料型別新增 `Bcd16`／`Bcd32`；`Registers` 模式新增 `InvalidRaw`（等於時品質為不可判定）與 `MultiplierIsPower`（放大倍率來源值作為 10 的次方）。
- 位元欄位：新增 `BitField` 模式（`StartBit`、`Length`），輸出 `(raw >> StartBit) & (2^Length − 1)`。代碼對照、位元欄位與多位元組合的代碼、文字、警報等級與圖示統一存於 `scada_point_states`；位元欄位沒有代碼時以數值處理。代碼以十進位保存；`code_radix`（10／16）只決定編輯與顯示方式，不影響解碼與警報判斷。
- 換位址＝更新 `scada_point_decoding_sources`，點位 ID 不變，歷史沿用。

### 1a. 資料表規劃（2026-12-17 決定）

共通原則：
- 正規化至第三正規化：會被引用、查詢或篩選的資料拆成資料表並以外鍵與 check constraint 保證；整筆讀寫的參數（解碼格式、字組順序等）才用 `jsonb`；可由其他欄位推導的資料不保存（控制動作由開關文字、代碼與按鈕式推導，不存 `actions`）。警報事件快照為刻意的反正規化，保留發生當下內容。
- 命名 snake_case；約束名 `pk_`／`fk_`／`ck_`／`ux_`／`ix_` 前綴；時間 `timestamptz`；列舉用 `text`＋check；警報等級 `smallint`（1 重大、3 一般、5 提示）；文字欄位 check 非空白。
- 外鍵明確標示刪除行為：從屬資料 `CASCADE`，被引用不可刪 `RESTRICT`。同設備限制以組合外鍵 `(equipment_id, point_id)` 保證。
- 修訂號 `revision int` 只在設備層（每次修改整批套用），作為並行控制。
- 布林欄位一律有資料庫預設值 false（警報開關狀態 `armed` 預設 true）。
- EF Core 無法描述的約束於遷移以 SQL 建立並在設定檔註明：名稱忽略大小寫唯一的運算式索引、組合外鍵刪除時只清空單一欄位（`ON DELETE SET NULL (欄位)`，PostgreSQL 15 以上）。
- **每張資料表與每個欄位以 EF Core `HasComment` 寫中文說明**，遷移後成為資料庫註解；以測試檢查所有資料表與欄位皆有註解（既有資料表一併補齊）。

前置：`add-site-floor-config` 任務 3.1 的 `site_pages`、`site_subsystems`、`site_subsystem_pages`。

| 資料表 | 欄位與約束 |
|---|---|
| `scada_equipment` | `id` PK；`name` 非空白；`subsystem_id` FK→`site_subsystems` RESTRICT；`page_id` FK→`site_pages` RESTRICT；`icon` 可空；`run_point_id` 可空，組合 FK `(id, run_point_id)`→設備點位；`show_beside_plan` 預設 false；`fire_panel` 預設 false；`revision`；`ux_` (`subsystem_id`, `page_id`, `lower(name)`) |
| `scada_equipment_points` | `point_id` PK FK→`scada_points` CASCADE；`equipment_id` FK CASCADE；`display_order`（同設備唯一）；`icon`、`off_text`、`on_text`、`unit`；`writable`；`pulse`（check：僅可寫入時可為 true）；`feedback_point_id` 可空，組合 FK 同設備且不等於自身；`feedback_timeout_ms` 可空，100–60000，僅可寫入時可填；`code_radix` check 10／16；`history_period_sec`、`history_change_by` 可空且 > 0；`ux_` (`equipment_id`, `point_id`) 供組合 FK |
| `scada_point_states` | PK (`point_id`, `code bigint`)；`point_id` FK→設備點位 CASCADE；`text` 非空白；`level` 可空 check 1／3／5；`icon`、`icon_state` 可空；`is_on` 預設 false，部分唯一索引限每點位最多一個 |
| `scada_point_alarms` | `point_id` PK FK→設備點位 CASCADE；`enabled`；`condition` check on／off／above／below／code；`threshold numeric`（above／below 必填，其餘必空）；`text`；`level` check 1／3／5；`arming_switch` 預設 false |
| `scada_point_arming` | `point_id` PK FK→`scada_point_alarms` CASCADE；`armed` 預設 true；`source` check manual／schedule／interlock；`updated_by` 可空；`updated_at` |
| `scada_equipment_card_cells` | PK (`equipment_id`, `row_index`, `column_index`)；組合 FK (`equipment_id`, `point_id`)→設備點位 CASCADE；`ux_` (`equipment_id`, `point_id`)；無資料＝預設排列 |
| `scada_point_decoding_sources` | PK (`point_id`, `role`, `ordinal`)；`role` check value／decimals／multiplier；`point_id` FK CASCADE；`source_point_id` FK→`scada_points` RESTRICT，`ix_`；「位址使用中」與發布時啟用位址直接查詢此表 |
| `scada_equipment_placements`／`scada_point_placements` | PK (`equipment_id`或`point_id`, `subsystem_id`, `page_id`)，項目 FK CASCADE；組合 FK (`subsystem_id`, `page_id`)→`site_subsystem_pages` CASCADE（取代 `add-point-board-pages` 原 `scada_page_placements`） |
| `scada_alarm_rules`（擴充） | `origin_point_id` 可空 FK→`scada_points` CASCADE（不指向設備點位表，避免警報模組依賴設備模組）、`origin_code` 可空；`ux_` (`origin_point_id`, `origin_code`)；手動與群組規則為空 |
| `scada_alarm_sources`（擴充） | `condition` check equals／above／below；`threshold`（規則同上）；`has_arming` |

警報跳到、攝影機與電表設定屬其他 change，各自新增資料表並遵循相同原則。

替代方案：狀態、警報、卡片排列與擺放存 JSON。改動少，但資料庫無法檢查內容，引用的點位刪除後殘留需程式清理，不採用。

替代方案：讓原始點直接屬於 Equipment。一個暫存器拆多個位元、或一個原始點同時作為小數位來源時無法表達，且模組改站號需逐一修改，不採用。

### 2. 位址啟用與額度

分配（修改生效）時把引用到的原始點設為 `Enabled`，並沿用 `PointActivation` 的額度檢查（整批不部分啟用）；超額時該次修改整批不套用。原始點不再被任何設備點位或來源引用時設為不啟用。

### 3. 控制設定入庫與寫入編碼

- 控制設定存於 `scada_equipment_points` 的 `writable`、`pulse`、`feedback_point_id`、`feedback_timeout_ms`；動作不保存，由狀態文字推導（例如 `{"啟動":1,"停止":0}`）。不保存優先順序：手動、排程與連動的衝突一律以最後受理的指令為準（見 `add-automation-rules` 決策 6）。`EquipmentControlService` 改從資料庫讀取，appsettings 的同名設定於遷移時匯入後停用。
- 寫入：控制入口接收工程值或動作，依設備點位解碼找到原始點，換算原始值：`Direct` 套用 `Invert`；`Registers` 逆算 `raw = value / (10^(−decimals) × multiplier)`（放大倍率或小數位取自來源時讀其最新值，無效則拒絕），依格式與字序編碼。按鈕式控制只產生「開」動作（`{"執行":1}`），排程與連動只能選開。暫存器位元寫入以 read-modify-write：先以 FC03 讀取，改變該位元後以 FC06 寫回；同一暫存器的寫入在 `ModbusDriver` 依序排隊，避免兩個位元同時改寫互相覆蓋。可控制的代碼對照以代碼作為動作值（例如 `{"關燈":0,"開燈":255}`），以 `WriteSingleRegister` 寫入。
- `ModbusDriver` 新增多暫存器寫入（`WriteMultipleRegisters`），單一暫存器仍用 `WriteSingleRegister`，Coil 用 `WriteSingleCoil`。
- 手動控制授權資源由 Device 改為 Equipment；既有授權依遷移對應表轉換。

### 4. 警報

點位警報修改生效時建立或更新對應的 `AlarmRule`（名稱＝警報文字、類別＝子系統、優先級：重大 1、一般 3、提示 5、頁面＝設備所在圖控）與 `AlarmSource`。`AlarmSource` 新增 `condition`（`equals`、`above`、`below`）與 `threshold`；`ActiveValue` 保留給 `equals`。`AlarmWorker` 依條件判斷，資料品質無效時沿用既有「資料不完整」處理。數位條件以解碼後的邏輯值判斷，因此反向點位不需特別處理。多狀態點位（代碼對照、以代碼顯示的位元欄位、多位元組合）每個有等級的代碼各建立一筆 `AlarmRule`＋`AlarmSource`（`equals` 該代碼），同一點位的規則共用一組警報開關。多狀態點位的警報文字可留白：規則與事件名稱依「等級-頁面-設備名稱-狀態」產生，事件以發生當下的名稱為準；有自訂文字時為「警報文字：狀態」。

警報群組取代成員（2026-12-14 決定）：點位加入警報群組後，其警報來源（含多狀態點位的各代碼）併入群組的 `AlarmRule` 作為該規則的多個 `AlarmSource`，不另建單點規則；群組任一來源成立即發生、所有來源可確認正常才恢復，沿用 `alarm-management` 的「通用警報群組」。點位離開群組時恢復為單點規則。事件快照的 `triggered_point_ids` 保留觸發的成員，供追查。替代方案：單點與群組各自產生警報，可直接追查單點，但值班人員會看到重複警報，不採用。

警報事件快照：`AlarmEvent` 現只存 `RuleId`、時間、確認與觸發點位，名稱與優先級在查詢時由 `AlarmRule` 取得，規則修改後歷史會跟著變。新增快照欄位 `level`、`subsystem_id`、`page_id`、`page_name`、`equipment_id`、`equipment_name`、`point_id`、`point_name`、`state_text`、`raw_value`、`value`、`text`，由 `AlarmWorker` 產生事件時自設備點位設定填入；查詢 API 直接回傳快照，不再以規則補名稱。新增索引 `(raised_at, level)`、`(floor_id, raised_at)`、`(equipment_id, raised_at)` 支援篩選。既有事件於遷移時以當時的規則名稱與優先級回填 `text`、`level`，其餘欄位留空並在畫面顯示「—」。

警報事件快照實作定案（5.2）：
- 欄位：`alarm_text`、`priority`、`level`（重大、一般、提示）、`subsystem_id`、`subsystem_name`、`page_id`、`page_name`、`equipment_id`、`equipment_name`、`point_id`、`point_name`、`state_text`、`trigger_value`，皆可為空並有中文註解。`level` 只用於點位警報產生的規則（優先級 1 重大、3 一般、5 提示）；手動與群組規則沒有等級，只有 `priority`。群組警報只有一個觸發點位時填該點位與其設備，多個時設備與點位為空。`subsystem_id` 在沒有設備時取規則的類別。
- 狀態 `state_text`：多狀態為代碼文字，數位為「開／關文字」，數值為「高於／低於 門檻與單位」。觸發值 `trigger_value` 為發生當下的工程值；取樣資料只保存解碼後的值，原始讀值（`raw_value`）不另保存。
- 索引改為 `page_id`、`equipment_id` 單欄索引；時間與等級的組合索引待資料量需要時再加。
- 遷移回填：舊事件依目前的規則、點位、設備與頁面盡力還原各欄位，無法判斷者留空，觸發值不回填。
- API：`GET /api/alarms` 的即時（`state=active`）與歷史（`state=all`）皆回傳快照欄位（沿用 `name`、`priority`、`category` 等舊欄位，值改取快照），並支援查詢參數 `level`（重大、一般、提示）、`subsystem`（子系統代碼）、`pageId`、`equipmentId`，與既有的 `from`、`to`、`priority`、`pointId`、`deviceId`、`category`。匯出使用同一個集合資源，加上 `format=csv`，不另設動詞路徑，回應為 `text/csv`（UTF-8 含 BOM），最多一萬筆；`format` 只接受 `json`（預設）與 `csv`。

### 4a. 點位警報開關

- 點位警報設定加入 `arming_switch`（布林）。開關狀態存於 `scada_point_arming`（見決策 1a），預設開啟，啟動時載入。
- 開關是點位的附屬控制：控制入口新增「警報開關」動作，目標為點位，沿用授權、衝突、稽核與排程；直接更新保存值，不呼叫 `ModbusDriver`。
- `AlarmSource` 新增 `has_arming`；`AlarmWorker` 判斷條件成立且開關開啟才觸發；開關由關閉改為開啟時重新評估該來源；由開啟改為關閉時，未確認的警報轉為已復歸並維持未確認（沿用 `security-alarm-arming`）。
- 控制入口（`POST /api/points/{pointId}/commands`）以 `kind` 區分對象：省略或 `control` 為設備控制，`arming` 為警報開關（`value` 1 開啟、0 關閉；其他值是驗證錯誤，回 400）。目標不是已啟用警報且提供開關的設備點位、或沒有權限時回 403。回應多一個 `targetKind`。
- 手動切換（2026-12-24 使用者決定）須同時具備該點位所屬設備的 `controlStart` 與 `controlStop`，因為開與關都會改變保全狀態；排程與連動來源不檢查手動權限。
- 排程目標沿用 `{ pointId, action }`，警報開關的動作為保留字 `arm`／`disarm`（與排程 v2 設計一致）；點位不是可切換的警報開關時整筆排程為對象無效。
- 稽核：`scada_equipment_control_audit` 新增 `TargetKind`（control／arming）；稽核查詢以操作代碼 `control.arming` 列出，屬「操作」類。保存值寫入 `scada_point_arming`（來源 manual／schedule／interlock，手動記帳號），結果為 written 且回饋 confirmed。
- 重新啟動後狀態由資料表保留，`AlarmWorker` 每輪從資料庫讀取。
- 讀取開關狀態（5a.3）併入監控快照 `GET /api/screens/{screen}/snapshot` 的 `arming`：本頁每個提供警報開關的點位一筆 `{ pointId, armed, source, changedAt, next: { armed, at } | null }`；沒有保存值時 `armed` 為 true、`source` 與 `changedAt` 為 null，不含操作帳號。卡片的讀值本來就取自快照，查看權限也沿用該端點（頁面查看權），因此不另設 `GET /api/points/{id}/arming`。
- `next` 取已發布且啟用的排程中，啟用時間與現在之後、非假日例外的最近一次開關動作；與排程執行相同，任一對象無效的排程整筆不算。
- 開關狀態與排程內容儲存後沿用畫面內容變更通知（`ScreenSnapshotRequired`）讓畫面重新讀取快照。
- 畫面：監控中切換開關以確認視窗確認後送出控制命令，成功才改變狀態；尚未取得快照的頁面開關停用並顯示「狀態未知」；工程區預覽不送出警報開關命令。卡片原有的控制摘要（`add-schedule-targets-and-control-history`，目前仍是預覽資料）保留不動，串接控制紀錄 API 時一併以伺服器資料取代。
- 取代 `add-security-alarm-arming` 原「一個開關對應多支偵測器」的設計（見 `specs/security-alarm-arming`）。開關屬於點位後不需要對應表，也不會有一支偵測器屬於多個開關的問題。

替代方案：以沒有通訊位址的「內部點位」作為開關，讓多支偵測器共用。開關與偵測器分離、需另外指派，不採用。

### 5. 圖控標記

`Marker` 的設備綁定改為 `EquipmentId`；讀取 API 的 `devices` 區塊改為 equipment，包含點位顯示設定、控制設定與運轉狀態點位。卡片依點位類型決定圖示磚、數值列或控制區，並依 `card_rows` 排列（前端已實作）。監控頁如何使用 `show_beside_plan` 見 `add-subsystem-graphics`。

原規格要求安全圖控固定列出所有警報開關。使用者決定每台設備自行選擇是否顯示在圖面旁且預設不顯示，因此警報開關改由設備卡片提供，不另設清單。取捨：未勾選時值班人員需點標記才能切換。

### 6. API

- `GET /api/equipment?subsystem=&page=`、`POST /api/equipment`、`PUT`／`DELETE /api/equipment/{id}`。
- `GET /api/equipment/{id}/points`：點位與設定、修訂號。
- `POST /api/equipment/{id}/point-previews`：驗證並回傳差異（衝突、缺暫存器、來源、額度）。
- `PUT /api/equipment/{id}/points`：帶修訂號整批套用（前端每項修改完成時自動送出：文字欄位離開時、選項與按鈕選定當下，沒有另外的發布步驟，使用者決定 2026-12-17；階段性退回見 `add-config-versions`），衝突 409，額度不足 409，驗證錯誤 400。
- 點位以起始位址 `addressId` 加解碼設定送出，數值型別所需的後續暫存器由伺服器依同一模組、同一位址區的連續位址取得，缺少時回報 `missingRegister`；代碼對照的代碼取自 `states`。點位佔用：暫存器位元只佔用該位元，其餘佔用全部數值來源，小數位與放大倍率來源不佔用。
- `GET /api/points/{id}/latest` 沿用，供預覽的實際讀值。
- 原始暫存器值沿用 `add-communication-connections` 決策 5b 的 `GET /api/acquisition/modules/{id}/readings?area=&offset=&count=`（與 ② 位址原始值同一支，2026-12-16 合併原本的 `/api/modules/{id}/registers`）：③ 以點位起始位址、`count` ≤ 4 呼叫，每個位址回傳 `value` 或失敗原因（`timeout`／`exception`＋例外碼／`offline`／`notCreated`）與 `readAt`。供 ③ 資料型別比對自動帶入；前端於開啟點位設定與按「重新讀取」時呼叫，不持續輪詢。
- 讀取設備點位設定使用 `AccountsModule.Import`；控制沿用既有控制入口與授權。

### 7. 遷移既有資料

> 2026-12-25 決定不做：系統尚未交付，沒有案場使用舊的 Device 資料與 appsettings 控制設定。以下保留為紀錄。

1. 每個既有 Device 標為通訊模組（類別 `communication-module`），並建立同名 Equipment（子系統依原類別對應、頁面留空待工程人員補齊）。
2. 為保留圖控、警報、排程、連動與歷史的引用，既有原始點的點位 ID 改作設備點位（轉為計算點，解碼為 `Direct`）；另建新的原始點承接其 `ModbusPoint` 綁定，作為通訊位址並維持啟用。
3. 圖控標記、`manual-control` 授權由 Device 對應到新建的 Equipment。
4. appsettings 控制設定匯入 `scada_equipment_points`，`FeedbackPointId` 轉為實際值。

## Risks / Trade-offs

- [遷移改變點位與原始點的對應] → 以既有點位 ID 作為設備點位保留所有引用與歷史；遷移前自動備份，BDD 驗證引用不變。
- [控制設定由 appsettings 移入資料庫] → 遷移後 appsettings 同名設定停用並在啟動時記錄警告，避免兩處設定不一致。
- [AO 逆算的四捨五入] → 依原始型別取整，寫入後讀回比對實際值；BDD 以 NModbus 模擬從站驗證 uint16 與 float32。
- [警報規則由點位自動產生，與既有通用警報群組並存] → 點位警報為單點規則；群組仍由 ④ 警報設定，群組可引用設備點位。加入群組的點位不另建單點規則（見決策 4「警報群組取代成員」），避免同一事件出現兩則警報。

## Migration Plan

與 `add-communication-connections` 一起部署：先執行資料庫遷移（含上述轉換與自動備份），再部署後端與前端。回退時還原備份與應用程式版本。

## Open Questions

- 既有 Device 對應到子系統的規則：由設備類別代碼對應 ① 的子系統，無法對應者標為待確認，在 ③ 列出提示工程人員補齊。
