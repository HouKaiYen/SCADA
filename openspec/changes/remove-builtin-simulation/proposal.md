# Proposal

## Why

產品內建了一套「模擬」：後端有 `simulation` 通訊協定與 `PUT /api/simulator/{address}`，前端有示範讀值、模擬值與假警報。這些讓畫面看起來有資料，卻不是真實訊號，容易讓現場人員把假值當成真實狀態，也讓測試跑在與正式環境不同的讀取路徑上。使用者已決定（2026-12-23）整套移除，測試改用測試程式自己啟動的 Modbus TCP 從站，畫面沒有真實讀值時誠實顯示「無讀值」與原因。

## What Changes

- **BREAKING** 後端移除 `simulation` 通訊協定：`SimulatedPointDriver`、`SamplingWorker` 與 `EquipmentControlService` 的模擬讀寫路徑、`PointBindingService` 的模擬點位查詢、點位綁定匯入允許的 `simulation` 協定值。
- **BREAKING** 移除測試專用端點 `PUT /api/simulator/{address}`，同步更新 `web/openapi/scada.json`、`web/src/shared/api/schema.d.ts`、`docs/development/api-contracts.md`。
- 既有資料庫中協定為 `simulation` 的設備需有處理方式（見開放問題 Q3）。
- BDD 新增共用的程序內 Modbus TCP 從站輔助模組（支援 FC1/2/3/4/5/6/15/16、可設定值），12 個 BDD 套件（9 個呼叫 `/api/simulator`、3 個只建立 `simulation` 設備）逐模組改用它；xUnit 內使用 `simulation` 設備的測試改用 `modbus` 設備。
- 前端移除假值：位址讀值示範（② 原始值）、③ 預覽的模擬值（`SimCell`、`simulation.ts`、EquipmentPreview 的「模擬值」）、監控總覽的示範警報、`use-equipment-device.tsx` 寫死的設定值預設 24，以及其他監控頁的示範資料（逐項盤點與處置見 design.md）。
- 沒有真實讀值時，畫面一律顯示「無讀值」並附原因：通訊位址未建立、模組離線、尚未讀到。
- 新增兩項規格：產品不得有內建模擬訊號且無讀值要說明原因；自動化測試以自行啟動的 Modbus 從站取代內建模擬。

## Capabilities

### New Capabilities

- `real-readings-only`: 產品不提供內建模擬訊號；沒有真實讀值時顯示「無讀值」與原因；後端不再接受 `simulation` 協定與模擬寫入端點。
- `test-fixtures`: 自動化測試以測試程式自行啟動的 Modbus TCP 從站提供讀值，不依賴產品內建的模擬來源。

### Modified Capabilities

- `scada-workspaces`: 「操作員監控總覽」補上沒有真實警報時不顯示示範警報的情境。

## 與其他進行中變更的衝突（步驟 2 檢查）

已搜尋 `openspec/changes/*`（排除 archive）關於 `simulator`、`simulation` 協定、模擬值、模擬預覽的內容。結果如下，細節見 design.md「步驟 2 檢查」。

純測試用語、可直接改字（本變更一併更新）：

- `add-screen-realtime-updates` tasks 3.1：已寫「以 NModbus 模擬從站」，無須修改。
- `add-equipment-point-mapping` tasks 8.1：已寫「NModbus 模擬從站」，無須修改。
- `build-scada-v1` tasks 3.2c、3.2c 續項、6.3 的「協定模擬器」「使用模擬器」改為「模擬從站」。

真實決策衝突（不在本變更偷偷改，列為開放問題）：

- `add-equipment-point-mapping` 的 `equipment-points` 需求「預覽與模擬」：③ 逐點設定模擬值與模擬離線，與本變更移除 ③ 模擬值直接相反（Q1）。
- `add-point-signal-inversion`：spec「點位預覽與模擬以邏輯值顯示」與 tasks 2.3「模擬預覽維持邏輯值」，前提是 ③ 模擬仍存在（Q1）。
- `scada-workspaces` 主規格「設備與狀態圖例預覽」的示範（含「模擬啟停與回授」）：圖例頁是否保留示範（Q2）。

## 開放問題（需要使用者決定）

- **Q1 ③ 預覽的模擬值**：你已決定移除 ③ 的模擬值，但 `add-equipment-point-mapping` 與 `add-point-signal-inversion` 兩個進行中的變更仍把它寫成需求。
  - 選項 A：本變更在實作前先修改那兩個變更的規格，③ 改為只顯示真實讀值與通訊狀態、不能手動設值（建議，與你的決定一致，也最單純）。
  - 選項 B：保留「預覽時工程人員可手填試算值，但標示為試算、不寫入任何讀值」的純前端試算，不算內建模擬訊號。
  - 選項 C：③ 完全移除預覽的讀值與警報判斷，改到監控頁看。
- **Q2 圖例頁（`/icons`）與多點位設備示範**：這是設計圖例的展示頁，不接任何資料。
  - 選項 A：保留，頁首固定標示「圖例示範，非真實訊號」，且不放在營運導覽（建議）。
  - 選項 B：移除示範互動（模擬啟停、警報確認示範），只留靜態圖示。
  - 選項 C：整頁移除。
- **Q3 既有資料庫中協定為 `simulation` 的設備**：
  - 選項 A：升級遷移把這類設備連同其點位、綁定一併標為停用並在畫面提示「通訊協定已移除，請重新設定」（建議，不遺失設定）。
  - 選項 B：遷移直接刪除這類設備與其點位綁定。
  - 選項 C：不處理，後端啟動時遇到就記錄警告、畫面顯示「無讀值：通訊協定不支援」。
- **Q4 沒有後端的示範頁**：紀錄頁「操作」分頁（`operationLog` 的 `demoRecords`）、排程與連動的示範（`demoSchedules`、`demoRules`、`demoInputs`）、控制履歷（`demoHistory`）、能源示範序列（`demoPowerSeries`、`demoDemand`）、攝影機（`demoCameras`）、可靠度（`demoAccumulated`）、樓層（`demoPlan`）。這些頁目前沒有後端，移除示範會變成空頁。
  - 選項 A：各自在對應的後端任務完成時移除（design.md 已逐項標出任務），本變更期間標示「示範資料」並不得與真實資料混合（建議）。
  - 選項 B：本變更立即全部移除，頁面顯示空狀態「尚無資料」，之後由各後端任務補回。
  - 選項 C：只立即移除警報、讀值相關的示範，其餘如 A。
  - 另外，控制履歷、紀錄頁等「歷史紀錄型」示範在 A 方案下需要明顯的「示範資料」標示，是否接受請一併確認。

## Impact

- 後端：`src/Scada.Server/Modules/Acquisition`（`SimulatedPointDriver.cs`、`AcquisitionController.cs`、`AcquisitionService.cs`、`AcquisitionModule.cs`、`SamplingWorker.cs`）、`Modules/EquipmentControl/EquipmentControlService.cs`、`Modules/Points`（`PointBindingService.cs`、`PointBindingImportController.cs`、`Data/DeviceConfiguration.cs` 欄位註解）、新增資料庫遷移（視 Q3）。
- API 契約：移除 `PUT /api/simulator/{address}`；`web/openapi/scada.json`、`web/src/shared/api/schema.d.ts`、`docs/development/api-contracts.md` 同步。
- 測試：`web/tests/api/` 12 個套件（呼叫 `/api/simulator`：acquisition、alarms、equipment-interlock、equipment-points、graphics、page-subscriptions、point-binding、point-decoding、realtime-screens；只建 `simulation` 設備：equipment-control、equipment-schedule、reliability）；xUnit 6 個檔案；新增 `web/tests/api/support/modbus-slave.mjs`。
- 前端：`web/src/features/equipment`、`alarms`、`point-board`、`graphics`、`lighting`、`energy` 等（design.md 盤點）。不涉及 `web/src/features/communication`（另有進行中的範例）。
- 其他變更：`build-scada-v1` tasks 三處改字；Q1 選 A 時另改 `add-equipment-point-mapping`、`add-point-signal-inversion`。
