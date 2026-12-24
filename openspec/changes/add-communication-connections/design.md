# Design

## Context

- `ModbusData.cs`：`scada_modbus_connections`（`id`、`transport` tcp/rtu、TCP 的 `host`/`port`、RTU 的 `serial_port`/`baud_rate`/`data_bits`=8/`parity`/`stop_bits`，以 check constraint 保證欄位組合，`serial_port` 唯一）；`scada_modbus_devices`（Device → 連線＋`unit_id`，TCP 0–255、RTU 1–247，同連線唯一）；`scada_modbus_points`（原始點位 → `area`＋0 起算 `address`）。
- `EquipmentData`：`Device(Id, CategoryCode, Name, Protocol)`、`Point(Id, DeviceId, Name, Enabled, IsCalculated)`。點位額度只計 `Enabled && !IsCalculated`。
- `ModbusDriver` 以 NModbus 逐一位址讀取（`ReadCoils`／`ReadInputs`／`ReadInputRegisters`／`ReadHoldingRegisters`，數量 1），寫入使用 `WriteSingleCoil`／`WriteSingleRegister`，逾時固定 1 秒。（本變更改為依連線設定，見決策 5a）
- `SamplingWorker` 樣本 `quality` 為 `good` 或 `communicationLost`。
- 沒有建立或列出連線的 HTTP API；BDD（`web/tests/api/modbus-*.mjs`）以 SQL 直接插入。
- 前端預覽：`features/communication/`（連線清單與表單）、`features/communication/`（`ModuleSection`、`AddressSection` 與 `model/address.ts` 規則），資料暫存於 localStorage。

## Goals / Non-Goals

**Goals:**
- 介面維持預覽版不變，改接後端 API；通訊以既有 NModbus 驅動能正常執行為基本要求。
- 沿用既有資料表與採集流程，避免另建平行的位址模型。

**Non-Goals:**
- 測試連線、BACnet/IP 設備與物件（屬 `add-bacnet-objects`）。
- 批次讀取、連線重用與設備設定檔匯入屬 `add-device-template-import`。

## Decisions

### 1. 通訊模組＝既有 Device，通訊位址＝既有原始點位

既有 `Device`＋`ModbusDevice` 正好是「連線＋Unit ID」，作為通訊模組；既有原始點位（非計算點＋`ModbusPoint`）作為通訊位址。新增設備類別 `communication-module` 標示這類 Device；`Point.Name` 存參考位址字串，新增 `scada_points.note` 存備註。設備（AHU 等實體）與設備點位由 `add-equipment-point-mapping` 新增的 Equipment 定義，引用這些原始點位。

替代方案：新建模組與位址資料表。會與採集、解碼、匯入、額度等既有流程重複，不採用。

### 2. 參考位址只是表示法

資料庫保存 `area`＋0 起算位址；前端與 API 輸入輸出以參考位址轉換（首碼 0/1/3/4，5 或 6 碼）。轉換規則在前端 `communication/model/address.ts` 已以 Vitest 驗證，後端在 API 邊界以相同規則驗證。

### 3. 新位址不啟用

② 建立的位址 `Enabled = false`，不採集、不計額度。③ 分配給設備點位或選為小數位、放大倍率來源時才啟用並檢查額度（見 `add-equipment-point-mapping`）。最後一個引用它的點位移除或改設定後改回不啟用。

### 4. API 契約

讀寫皆使用 `AccountsModule.Import`（管理員、工程人員），通訊位址不對操作員公開。

- `GET /api/acquisition/connections`：連線、模組（含位址數、已使用數）與彙總狀態。
- `POST`／`PUT`／`DELETE /api/acquisition/connections/{id}`。
- `POST /api/acquisition/connections/{id}/modules`、`PUT`／`DELETE /api/acquisition/modules/{id}`。
- `GET /api/acquisition/modules/{id}/addresses`：位址、備註、使用情形。
- `POST /api/acquisition/modules/{id}/addresses`：`{ from, to, note }` 範圍或 `{ rows: [{ address, note }] }` 匯入，回傳新增數、略過數與錯誤列。
- `PATCH /api/acquisition/addresses/{id}`（備註）、`DELETE /api/acquisition/addresses/{id}`。
- 回應：驗證錯誤 400（欄位錯誤）、重複 IP 與埠／序列埠／Unit ID 409、仍有模組或使用中刪除 409、不存在 404、變更 transport 400。
- 稽核：`acquisition.connection.*`、`acquisition.module.*`、`acquisition.address.*`。

### 5. 通訊執行沿用 NModbus

採集依啟用位址所屬 Device 找到連線與 Unit ID，沿用 `ModbusDriver` 既有的逐一讀取；改 Unit ID 只更新 `scada_modbus_devices`，下一輪取樣生效。狀態彙總以每個啟用位址最近一筆樣本的 quality 計算，依模組、連線彙總。

### 5c. 各連線互不等待

原本全部連線的讀寫共用一把鎖並逐一讀取，一台設備斷線會讓整輪採集停頓數十秒，其他設備的警報、連動與控制都跟著延遲。改為每條連線各有一把鎖（RTU 匯流排同一時間仍只有一個請求），每條連線的讀取各自進行。每輪取樣最多等待 1 秒，已讀完的連線先存入並計算點位；未讀完的連線保留前次讀值，讀完後於之後的輪次存入。讀取期間設定已改變的結果捨棄。

位址在本次執行中還沒以目前設定讀過時，不以資料庫中過去的讀值計算點位，這些點位的警報沿用目前狀態，其他點位照常判斷。連續連不上的次數超過連線的重試次數時，該次讀取其餘位址直接視為通訊中斷，不逐一等待逾時。BACnet/IP 設備共用一個讀取，不影響 Modbus。

### 5a. 逾時與重試

`scada_modbus_connections` 新增 `timeout_ms`（100–10000，預設 1000）與 `retries`（0–5，預設 1），以 check constraint 保證範圍，既有連線遷移為預設值。`ModbusDriver` 以連線的逾時取代固定 1 秒，逾時後重試指定次數，全部失敗才回報 `communicationLost`；控制寫入同樣套用。API 的連線欄位為 `timeoutMs`、`retries`，與前端預覽一致（2026-12-14 決定，取代原「非目標」中的逾時重試）。

### 5b. 位址原始值的診斷讀取

② 展開模組位址表時，對該模組所有位址（含未啟用）做診斷讀取，供試機對照原始值與判斷資料型別（2026-12-16 決定，選「開著頁面時臨時讀取」而非只顯示已啟用位址）。

**快照 API**（② 與 ③ 共用，2026-12-16 合併 `add-equipment-point-mapping` 原本的 `/api/modules/{id}/registers`）：

- `GET /api/acquisition/modules/{id}/readings?area=&offset=&count=`：不帶參數時為模組所有位址，帶 `area`、`offset`、`count`（≤ 4）時為該段位址（③ 資料型別比對用）。每個位址回傳 `{ ref, area, offset, addressId?, readAt, value }` 或 `{ ref, area, offset, addressId?, readAt?, fault: { kind, code? } }`，`kind` 為 `timeout`／`exception`／`offline`／`disabled`（連線或模組已停用，不讀取）／`notCreated`（只有帶參數時會出現）。
- 已啟用的位址取採集快取（採集每輪記錄在記憶體的最近一次原始讀取結果與時間，不寫入資料庫；尚無採集結果時改做診斷讀取）；未啟用的位址做診斷讀取。回傳以位址排序（區段先、偏移後），回應為陣列。

**即時推送**（2026-12-16 決定採 SignalR，不輪詢，與 `add-screen-realtime-updates` 同一套訂閱）：

- ② 以 `SubscribeScreen("diagnostic:{moduleId}[,{moduleId}…]")` 訂閱目前展開的模組（最多 4 個，展開或收起時以新清單重新訂閱，符合「一條連線只訂閱一個畫面」），限工程角色。
- 有訂閱者時，伺服器每 3 秒對這些模組的未啟用位址做診斷讀取，連同採集快取中已啟用位址的變化推送 `ModuleReadingsChanged { moduleId, readAt, changes: [{ addressId, value } | { addressId, fault }] }`，只送有變化的位址；沒有訂閱者時停止診斷讀取。重連或收到 `ScreenSnapshotRequired` 時重取快照。

**讀取方式：**

- 診斷讀取沿用 `ModbusDriver` 與連線的逾時、重試，排入該連線既有的讀取佇列，不與採集同時送出（RTU 匯流排同一時間只能有一個請求）。
- 未啟用位址依模組的區塊大小合併相鄰位址批次讀取（`add-device-template-import` 決策 4）；整批回應例外碼時改為逐一讀取該批，找出失敗的位址。連線無法建立或逾時時，同一模組其餘位址直接帶同一原因，不再逐一等待逾時。每批最多合併 16 個相鄰位址（模組區塊大小設定完成前的固定值），不跨過未建立的位址。
- 結果不寫入樣本、不影響點位品質與狀態彙總，不啟用位址、不計點位額度。
- NModbus 的 `SlaveException` 對應 `exception` 與例外碼；逾時（含重試）對應 `timeout`；無法建立連線對應 `offline`。
- 換算表在前端計算（`address-readings.ts` 的 `conversionTable`，沿用 `number-decode.ts` 的 `explainRegisters`），API 只回傳 16 位元原始值。BACnet 物件回傳讀到的值，不提供換算。
- 權限同其他通訊 API（`AccountsModule.Import`）；診斷讀取不記稽核（只讀）。

### 6. ② 的步驟狀態維持「可設定」

只用 BACnet 的案場不需要 Modbus 連線，② 不判斷完成。

## Risks / Trade-offs

- [逐一位址讀取在位址多時較慢] → 首版維持既有行為確保 NModbus 正常執行，批次讀取列為後續最佳化。
- [Device 同時承載舊資料的「設備」語意] → 以類別 `communication-module` 區分，既有 Device 於 `add-equipment-point-mapping` 的遷移轉為模組並建立對應 Equipment。
- [修改 IP、序列埠或 Unit ID 影響所有位址] → 表單提示影響的模組或位址數。
- [診斷讀取拖慢採集，或在 RTU 匯流排上與採集衝突] → 排入連線的讀取佇列、已啟用位址取採集快取、未啟用位址批次讀取，只在有訂閱者時讀取；`readAt` 讓工程人員知道資料時間。

## Migration Plan

1. 遷移新增 TCP 唯一索引、`scada_points.note`、類別 `communication-module`。
2. 既有 Device 與原始點位的轉換由 `add-equipment-point-mapping` 的遷移處理，兩個 change 一起部署。
3. 回退時還原應用程式版本；新增欄位與類別不影響舊版讀取。
