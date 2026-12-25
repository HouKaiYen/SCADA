# Design

## Context

- 前端範例已完成並經使用者試用：`features/device-templates/model/device-template.ts`（設定檔模型、檢查、迴路展開、匯入預覽 `planDeviceImport`、套用 `applyDeviceImport`、讀取次數 `readRequests`）、`device-template-file.ts`（JSON 檔格式 `scada-device-template` v1）、`features/device-templates/`（編輯器）、`features/device-templates/components/DeviceImportDialog.tsx`（② 匯入）。資料存於瀏覽器。
- 後端 `ModbusDriver` 每個位址讀取數量 1，且每次讀取建立新連線；`add-communication-connections` 加入連線的逾時與重試。
- 前端模型為「通訊模組（連線＋Unit ID）1 對多設備（每迴路一台）」，與 `add-communication-connections`、`add-equipment-point-mapping` 的 Device＝模組、Equipment＝設備一致。

## Goals / Non-Goals

**Goals:**
- 匯入結果與 ③ 手動建立相同，之後照常編輯。
- 多迴路設備在每輪取樣內讀完。

**Non-Goals:**
- 伺服器保存設定檔庫（設定檔以檔案在案場間攜帶）。
- BACnet MS/TP 路由（DNET／DADR）、次要連線、封包或接收延遲、BACnet 批次讀取（ReadPropertyMultiple）。

## Decisions

### 1. 設定檔只在前端

設定檔的編輯、檢查與 JSON 讀寫都在前端，伺服器不保存設定檔。理由：設定檔是跨案場攜帶的工程資料，不屬於任何案場；離線案場以檔案傳遞即可。

替代方案：伺服器保存設定檔庫。每個案場各一份，仍需檔案在案場間攜帶，不採用。

### 2. 匯入以一個交易建立

前端把設定檔依迴路展開後送出 `POST /api/acquisition/device-imports`，請求內容為 `{ connection: { id } | { host, port }, module: { id } | { unitId, name }, registerBlock, coilBlock, equipment: [{ name, subsystemId, pageId, icon, meter?: { kind }, points: [{ area, offset, meterItem?, settings }] }] }`，`settings` 與 ③ 發布點位的欄位相同，不送設定檔本身。伺服器在單一交易中依序呼叫連線、模組、位址、設備、點位與電表既有的服務（驗證規則只有一份），一步失敗仍繼續檢查其餘內容；建立預覽時一律回滾，回傳全部問題與將建立的數量（201）。`PATCH /api/acquisition/device-imports/{id}`（`{status: "applied"}`）以暫存內容重做一次，沒有問題才認可交易，否則整批回滾並以 400 回傳全部問題。預覽暫存於記憶體 30 分鐘，同一筆只能套用一次。稽核記錄 `acquisition.device-import`，含建立的設備與點位數。

BACnet/IP 型號以 `bacnet: { id } | { host, port, name }` 取代 `connection`、`module` 與區塊大小，點位的 `area` 為物件類型、`offset` 為物件編號。兩種協定共用同一匯入流程，只有通訊設備、位址檢查與建立（`DeviceImportProtocol`）不同：BACnet 呼叫 `BacnetConfigurationService` 建立設備並補齊物件（已有的沿用，每批 500 個）。通訊設備建立失敗時仍檢查點位的類型與位址，以一次列出全部問題。新建的 BACnet 設備計入摘要的 `modules`。點位額度在設備點位發布時尚未檢查（延後），匯入沿用現況不另外檢查。

替代方案：前端依序呼叫各 API。中途失敗會留下部分資料，不採用。

### 3. 區塊大小存在模組

`scada_modbus_devices` 新增 `register_block`（1–125）與 `coil_block`（1–2000），可空值，空值使用預設 64／512。匯入新建模組時帶入設定檔的值；匯入到既有模組時不覆蓋。② 的模組設定可修改。

### 4. 批次讀取與連線重用

採集每輪依連線分組，同一連線內依模組、區段排序並合併相鄰位址（不超過區塊大小、不跨未啟用位址，沿用診斷讀取的 `ReadingBlocks` 分組），由 `ModbusBatchReader` 以多值讀取後拆回各位址。`ModbusDriver` 在一輪讀取期間保留該連線的 NModbus master（TCP 連線或序列埠），讀取與控制寫入依序共用，輪末關閉；寫入一律改用新開的連線且不重送。沿用的連線被對方關閉時換新連線再讀一次；其他 IO 錯誤與逾時即丟棄連線。每批讀取套用連線的逾時與重試。整段回應例外碼（例如某位址不存在）時改為逐一讀取，只讓失敗的位址變壞。

替代方案：保持逐點讀取但加大逾時。仍然太慢，不採用。

## Risks / Trade-offs

- [部分設備不支援一次讀多個暫存器或區塊內有不存在的位址] → 只合併啟用位址且不跨空洞；仍不支援時工程人員在設定檔或模組調小區塊大小（最小 1 即逐點讀取）。
- [設備端可能在一輪中主動斷線] → 換新連線再讀一次；連線不跨輪保留。
- [匯入大量迴路的交易較大] → 迴路上限 64，點位數有限，單一交易可接受。

## Migration Plan

1. 遷移新增 `register_block`、`coil_block`（既有模組為空值，使用預設）。
2. 部署後端的批次讀取，以既有 BDD 驗證讀值不變。
3. 前端匯入改接 API。回退時還原應用程式版本，新欄位不影響舊版。
