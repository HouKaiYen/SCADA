# Design

## Context

- `ModbusData.cs`：`scada_modbus_connections`（`id`、`transport` tcp/rtu、TCP 的 `host`/`port`、RTU 的 `serial_port`/`baud_rate`/`data_bits`=8/`parity`/`stop_bits`，以 check constraint 保證欄位組合，`serial_port` 唯一）；`scada_modbus_devices`（設備 → 連線 + `unit_id`，TCP 0–255、RTU 1–247，同連線唯一，FK 含 transport）。
- `BacnetData.cs`：`scada_bacnet_devices` 直接以設備保存 IPv4 + 埠，沒有連線實體。
- `PointSampler` 每筆樣本的 `quality` 為 `good` 或 `communicationLost`。
- 驅動逾時固定 1 秒，沒有重試設定。
- 沒有建立或列出連線的 HTTP API；BDD（`web/tests/api/modbus-*.mjs`）以 SQL 直接插入。
- 前端建置流程：`web/src/features/setup/`，② 目前為建置中說明。

## Goals / Non-Goals

**Goals:**
- 先以預覽資料完成畫面與驗證規則，API 契約同時定義，之後替換資料來源不改畫面。

**Non-Goals:**
- 測試連線、逾時重試、站號與 BACnet 位址編輯（屬 ③）。

## Decisions

### 1. 職責劃分：② 管通道、③ 管設備

Modbus TCP 連線只記錄 IP 與埠，不區分閘道或直連 TCP IO 設備：直連設備就是一條連到設備本身 IP 的連線，再於 ③ 掛上一台設備（Unit ID 通常為 1）。使用者選擇不新增「用途」欄位，只在畫面文字說明兩種用法。

使用者選擇 ② 只維護通訊通道。站號與 BACnet 位址在資料庫中屬於設備，於 ③ 建設備時設定，避免同一台設備拆在兩頁。② 以唯讀方式呈現掛載設備與 BACnet 位址，讓工程人員確認通訊全貌。

### 2. 前端模組 `web/src/features/communication/`

- `communication.ts`：型別（`ModbusConnection`、`AttachedDevice`、`BacnetEndpoint`、`LinkStatus`）、純函式 `validateConnection(draft, existing)`、`aggregateStatus(devices)`、`formatSerial(connection)`（如 `9600 8N1`）。
- `communication-store.ts`：預覽用 localStorage（`scada-preview-connections`），首次載入提供示範資料（一台 TCP 閘道、一條 RTU 匯流排、兩台 BACnet 設備）以便檢視清單；掛載設備與 BACnet 設備為唯讀示範資料。之後改為呼叫 API。
- `CommunicationStep.tsx`：三區清單（表格，可展開掛載設備）、新增／編輯表單、刪除確認與拒絕提示。
- `ConnectionForm.tsx`：類型選擇（僅新增時可選）、依類型顯示欄位；鮑率以常用值下拉（1200–115200）。

### 3. ② 的步驟狀態維持「可設定」

只用 BACnet 的案場不需要 Modbus 連線，以「至少一條連線」作為完成條件會誤判未完成並在 ③ 顯示錯誤提示。② 先標為 `none`（可設定），說明項目更新為 Modbus TCP 閘道、Modbus RTU 匯流排、BACnet/IP 設備位址（於 ③ 設定）。

### 4. 資料庫與 API（後續任務）

- 遷移：`scada_modbus_connections` 新增 `name text NOT NULL`（畫面稱「盤名」），既有資料回填 `host:port` 或 `serial_port`；新增 TCP `(lower(host), port)` 唯一索引（部分索引，transport = 'tcp'）。
- `GET /api/acquisition/connections`：回傳 Modbus 連線（含掛載設備名稱、Unit ID、彙總狀態）與 BACnet 設備位址及狀態。
- `POST /api/acquisition/connections`、`PUT /api/acquisition/connections/{id}`、`DELETE /api/acquisition/connections/{id}`。
- 權限：讀寫皆使用 `AccountsModule.Import`（管理員、工程人員），通訊位址不對操作員公開。
- 回應：驗證錯誤 400（欄位錯誤）、重複主機埠或序列埠 409、仍有設備時刪除 409（附設備數）、不存在 404、PUT 變更 transport 400。
- 稽核：`[AuditedOperation("acquisition.connection.create|update|delete", ...)]`。
- 狀態彙總：以每個點位最近一筆樣本的 quality 計算，依設備再依連線彙總。
- 連線變更後，採集服務於下一輪取樣使用新參數。

## Risks / Trade-offs

- [預覽示範資料與正式資料不同] → 示範資料只存在瀏覽器，正式版改由 API 提供；初始資料庫無連線時顯示引導說明。
- [修改主機或序列埠會影響所有掛載設備] → 編輯表單顯示「此變更會影響 N 台設備」提示。
- [RTU 序列埠唯一但 TCP 不限制] → 新增 TCP 主機埠唯一索引，避免同一閘道重複建立。
