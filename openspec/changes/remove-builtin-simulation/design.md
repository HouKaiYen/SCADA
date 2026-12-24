## Context

產品現在有兩套模擬：後端的 `simulation` 通訊協定（由 `PUT /api/simulator/{address}` 寫入假讀值），以及前端各頁的示範資料。使用者決定（2026-12-23）全部移除。真實讀值已有 Modbus TCP／RTU 與 BACnet/IP 驅動，BDD 也已有兩份自行啟動 Modbus TCP 從站的範例（`web/tests/api/modbus-tcp.mjs`、`web/tests/api/equipment-control-points.mjs`）。

注意：能源模組的「需量卸載模擬」（`DemandSheddingSimulation`、`DemandSimulationController`、`scada_demand_simulation_runs`、`/api/energy/demand/simulation*`）是用歷史資料做假設情境試算，不是內建訊號，**不在本變更範圍**。

## Goals / Non-Goals

**Goals**

- 後端不再有 `simulation` 協定與寫假值端點；測試改走真實的 Modbus 通訊路徑。
- 前端不再顯示任何假值；沒有真實讀值時顯示「無讀值」與原因。
- 每一步都保持建置與完整 BDD 為綠燈。

**Non-Goals**

- 不改 `web/src/features/communication`（另有範例進行中）。
- 不移除需量卸載試算。
- 不新增通訊功能；ModbusDriver 與 BacnetDriver 行為不變。

## 盤點一：後端與測試使用處

### 後端（`src/Scada.Server`），共 9 個檔案、12 處

| 檔案 | 內容 | 處置 |
|---|---|---|
| `Modules/Acquisition/SimulatedPointDriver.cs` | `IPointReader` 介面與 `SimulatedPointDriver` | 刪除檔案；`IPointReader` 只有它一個實作，一併移除 |
| `Modules/Acquisition/AcquisitionModule.cs`:12,16 | 註冊 `SimulatedPointDriver` 與 `IPointReader` | 移除註冊 |
| `Modules/Acquisition/AcquisitionController.cs`:26-31 | `PUT simulator/{address}` | 移除動作 |
| `Modules/Acquisition/AcquisitionService.cs`:7,9,43-55 | 建構子注入 driver、`SimulatorReading`、`SetSimulatorReading`（查 `device.Protocol == "simulation"`） | 移除方法與注入 |
| `Modules/Acquisition/SamplingWorker.cs`:16,55 | 注入 `IPointReader reader`、查 `simulation` 設備點位並讀取 | 移除模擬讀取段落與注入 |
| `Modules/EquipmentControl/EquipmentControlService.cs`:15,87 | 注入 `SimulatedPointDriver`、讀取模擬設備的回授 | 回授改只走 Modbus／BACnet，移除注入 |
| `Modules/Points/PointBindingService.cs`:157 | 查 `simulation` 設備的點位 | 移除該分支 |
| `Modules/Points/PointBindingImportController.cs`:24 | 允許的 `protocol` 含 `simulation`，缺省走模擬 | 移除 `simulation`；缺省值的處理見下方「匯入缺省協定」 |
| `Modules/Points/Data/DeviceConfiguration.cs`:21 | 欄位註解「modbus、bacnet、simulation」 | 改註解並新增遷移更新註解（資料庫表欄皆需中文註解） |
| 資料庫既有資料 | 協定為 `simulation` 的設備列 | 新增 EF Core 遷移，處置見 Q3 |

匯入缺省協定：目前 `protocol` 為 null 時走模擬路徑。移除後 `protocol` 缺省 SHALL 要求明確指定，null 回 400，並更新 `web/tests/api/point-binding-import.mjs` 與 `protocol-binding-import.mjs` 對缺省協定的情境（任務 3.2 一併核對）。

### API 契約與文件

- `web/openapi/scada.json`、`web/src/shared/api/schema.d.ts`：移除 `/api/simulator/{address}` 與 `SimulatorReading`，由既有的契約產生流程重產。
- `docs/development/api-contracts.md`:91：刪除該列。
- `openspec/changes/restful-api-conventions/design.md`:56 提到 `/api/simulator` 為不改路徑的名詞路徑，內容為歷史說明，不改；archive 內不動。

### xUnit（`tests/Scada.Server.Tests`），6 個檔案

- 以 `new Device(..., "simulation")` 建立設備：`Accounts/RoleGrantMigrationPostgresTests.cs`:47（SQL 插入）、`Acquisition/PointDecodingSourcePostgresTests.cs`:31、`Equipment/EquipmentSchemaPostgresTests.cs`:36、`EquipmentControl/Interlocks/EquipmentInterlockPostgresTests.cs`:56-57、`Screens/PageScreenResolverPostgresTests.cs`:33、`Screens/ScreenContentInterceptorPostgresTests.cs`:35。處置：改用 `"modbus"`；這些測試不採集，不需要從站。
- `EquipmentInterlockPostgresTests.cs`:93 直接建立 `SimulatedPointDriver`：改為測試用的 `ModbusDriver` 替身或內建於測試專案的 Modbus TCP 從站（`SimulatedRtu.cs` 已有 RTU 從站可參考），在任務 2.9 決定最小做法。
- 已存在的測試從站不屬於「內建模擬」，保留：`Acquisition/SimulatedRtu.cs`、`ModbusDriverTests.cs`、`BacnetDriverTests.cs` 的 `simulator` 變數（BACnet 從站）。為避免日後 grep 混淆，`SimulatedRtu` 在任務 3.4 改名為 `TestModbusRtuSlave`。
- `Energy/DemandSheddingSimulationTests.cs` 屬需量卸載試算，不動。

### BDD（`web/tests/api`），12 個套件

呼叫 `/api/simulator/` 共 11 處、9 個套件：

| 套件 | 位置 | 說明 |
|---|---|---|
| `acquisition.mjs` | :8 建設備、:19 寫值 | 採集基本行為 |
| `alarms.mjs` | :8、:25 | 警報觸發與復歸 |
| `equipment-interlock.mjs` | :14、:40 | 互鎖條件 |
| `equipment-points.mjs` | :378、:388、:558、:566 | 設備點位、計算點位、狀態 |
| `graphics.mjs` | :35 | 圖控取樣 |
| `page-subscriptions.mjs` | :64 | 頁面訂閱推送 |
| `point-binding.mjs` | :38 | 改綁後保留採樣 |
| `point-decoding.mjs` | :9、:36 | 解碼規則預覽與採樣 |
| `realtime-screens.mjs` | :20 | 畫面快照與推送 |

只建立 `simulation` 設備、不呼叫寫值端點的套件：`equipment-control.mjs`:21、`equipment-schedule.mjs`:11、`reliability.mjs`:6。

已有自己的從站可抽出共用：`modbus-tcp.mjs`、`equipment-control-points.mjs`、`acquisition-connections.mjs`、`modbus-configuration.mjs`（核對後決定是否改用共用輔助模組，屬任務 1.3 的可選整理）。

## 盤點二：前端示範與模擬來源

搜尋 `demo|Demo|示範|模擬|simulat|sample|mock`（排除 `features/communication`，`sample` 多為即時推送的取樣名稱，已排除）。處置欄「現在」代表本變更任務 4.x 處理；「待後端」代表等所列任務完成時移除，在那之前依 Q4 方案 A 加「示範資料」標示。

### 現在移除

| 來源 | 內容 | 處置 |
|---|---|---|
| `features/equipment/model/demo-address-readings.ts`、`address-usage.ts`（`demoAddressReadings`、`demoReadFaults`）、`api/equipment-store.ts` | ② 位址原始值的假讀值與假讀取失敗 | 移除假讀值；② 顯示真實診斷讀取，沒有時顯示「無讀值」與原因。真實診斷讀取 API 屬 `add-communication-connections` 4.4／4.5，未完成前 ② 一律顯示「無讀值：尚未讀到」 |
| `features/equipment/model/simulation.ts`、`components/SimCell.tsx`、`EquipmentPreview.tsx`、`features/equipment/index.ts` | ③ 預覽的模擬值、模擬離線、模擬啟停回授 | 移除，③ 只顯示真實讀值與通訊狀態；牽涉 Q1 |
| `features/equipment/hooks/use-equipment-device.tsx`:388 附近的 `setpoints[point.id] ?? 24` | 設定值預設 24 | 改為無讀值時不預填，顯示「無讀值」 |
| `features/alarms/model/auto-jump.ts`:82-130（`demoAlarms`，`stored === null` 時回傳）、`features/alarms/api/alarm-store.ts`:50-63（示範群組 `demo-fire-3f`、`demo-${name}`） | 監控總覽即時警報的範例列與示範警報群組 | 移除範例警報；沒有紀錄時顯示「目前沒有警報」。警報群組的預設改為空，由使用者設定 |
| `features/point-board/components/AlarmRows.tsx`、`model/board-context.ts`、`hooks/use-board-view.ts`、`features/graphics/hooks/use-monitored-devices.ts`、`features/lighting/hooks/use-lighting-controls.ts`、`components/LightingEditor.tsx` | 讀取 `demoReadings` 並以之判斷顯示 | 核對後，若只是即時推送寫入的真實讀值快取，更名為 `liveReadings` 並保留（`equipment-store.ts`:41 註解已說明名稱是預覽時期遺留）；若含預設值或假值，改為無讀值 |
| `features/energy/components/MeterPreview.tsx`、`EnergyMonitor.tsx`、`EnergyEditor.tsx`、`VirtualMeterSettings.tsx`、`model/energy-analysis.ts` 的 `demoReadings` | 同上，電表即時讀值來源 | 同上核對；沒有讀值時顯示「無讀值」 |
| `features/graphics/hooks/use-floor-state.ts`、`shared/floor-plan/hooks.ts`（`SimulatedCommand`） | 平面圖卡片模擬指令回授 | 移除模擬回授，指令只呼叫真實控制 API，回授取真實讀值 |

### 待後端任務完成時移除

| 來源 | 內容 | 移除時機 |
|---|---|---|
| `features/operation-log/model/operation-log.ts`:50,186（`demoRecords`） | 紀錄頁「操作」分頁示範紀錄 | `add-automation-rules` 3.5（操作紀錄寫入稽核）與 `add-frontend-data-layer` 3.7 |
| `features/schedules/api/schedule-store.ts`（`demoSchedules`）、`features/schedules/components/PreviewSchedules.tsx`、`app/pages/ScheduleAutomationTabs.tsx` | 排程示範資料 | `add-schedule-targets-and-control-history` 4.1 與 `add-frontend-data-layer` 3.7 |
| `features/automation/api/rule-store.ts`（`demoRules`）、`components/AutomationRules.tsx`、`TrialSection.tsx`、`ConflictDemo.tsx`、`model/virtual-button-run.ts`（`demoInputs`） | 連動規則示範與試跑輸入 | `add-automation-rules` 後端任務與 `add-frontend-data-layer` 3.7；`ConflictDemo`、`TrialSection` 是「試跑」說明，屬衝突規則的設計說明，留待 Q4 確認 |
| `features/control-history/model/control-history.ts`（`demoHistory`）、`components/ControlSummary.tsx` | 控制履歷示範 | `add-schedule-targets-and-control-history` 4.1 |
| `features/energy/model/history-source.ts`、`meter-history.ts`（`demoPowerSeries`）、`components/MeterHistoryDialog.tsx` | 電表歷史趨勢示範序列 | `add-energy-meter-insights` 2.4 與 `add-frontend-data-layer` 3.8 |
| `features/energy/components/LoadSheddingCard.tsx`、`model/load-shedding-sim.ts`（`demoDemand`，`simulateShedding`） | 需量卸載卡的示範需量 | `add-frontend-data-layer` 3.8；`simulateShedding` 試算本身保留（非訊號） |
| `features/reliability/api/reliability-store.ts`、`components/ReliabilityReport.tsx`（`demoAccumulated`） | 可靠度累計示範 | `add-frontend-data-layer` 3.8 |
| `features/cameras/api/camera-store.ts`、`model/cameras.ts`（`demoCameras`）、`components/CameraFeed.tsx`、`StreamSourceFields.tsx` | 攝影機示範清單與影像 | `add-alarm-jump-targets` 後續後端任務與 `build-scada-v1` 的攝影機任務 |
| `features/site/model/demo-floor.ts`、`floor-plan.ts`（`demoPlan`）、`api/preview-floor.ts`、`features/intercom/components/IntercomFloorPlan.tsx`（`demoFloor`） | 預覽用示範樓層（`3F`~`12F`）與示範平面圖 | `add-site-floor-config` 後端任務完成後 |
| `features/elevator/api/elevator-store.ts`、`components/ElevatorCard.tsx` | 電梯示範狀態 | 電梯無任何後端任務，列為 Q4 範圍，需使用者確認 |
| `features/virtual-buttons/api/virtual-button-store.ts` | 虛擬按鍵示範按鍵 | `add-virtual-buttons` 後端任務 |
| `features/surveillance/components/SurveillanceEditor.tsx`、`features/lighting/*`（預覽）、`app/PreviewWorkspace.tsx`、`app/pages/setup/*`、`graphics/PreviewGraphics.tsx` | 預覽殼層與示範說明文字 | 逐檔核對；只是說明文字則保留，含假值者併入「現在移除」 |

### 例外：圖例頁（不是產品訊號）

`app/pages/gallery/*`（`icon-catalog-data.ts`、`MultiPointDemo.tsx`、`EquipmentIconGallery.tsx`、`ScadaIconCatalog.tsx`、`FloorPlanDemo.tsx`）是 `/icons` 圖例與設計展示，不接資料。處置見 Q2，預設建議保留並標示「圖例示範，非真實訊號」。

## Decisions

### D1 共用 BDD Modbus 從站

新增 `web/tests/api/support/modbus-slave.mjs`，匯出 `startModbusSlave({ host = '127.0.0.1', port = 0 })`，回傳 `{ port, close, setHolding(unit, address, value), setInput, setCoil, setDiscrete, getHolding, getCoil, setOffline(unit), setException(unit, code) }`。

- 以 `node:net` 實作 Modbus TCP（MBAP 標頭 + PDU），支援 FC1、2、3、4、5、6、15、16；未支援功能碼回例外碼 01。
- 以 Unit ID 分開暫存器空間，預設 0 值。寫入類功能碼更新同一份空間，測試可讀回驗證寫入。
- 單一從站實例由一個套件使用，埠號用 0 由系統配置；`close()` 銷毀所有連線。
- `modbus-tcp.mjs`、`equipment-control-points.mjs` 內現有的臨時從站，在任務 1.3 以新模組重寫並保持斷言不變，證明輔助模組與現有行為相容。

### D2 BDD 以設備連到從站取代 `/api/simulator`

每個套件把「建立 `simulation` 設備 + `PUT /api/simulator/{address}`」改為「建立 `modbus` 設備（主機 `127.0.0.1`、從站埠、Unit ID）+ 點位綁定到某保持暫存器位址 + `slave.setHolding(...)`」，值的轉換與縮放沿用既有的解碼規則。等待採集週期的輪詢已存在於多數套件（`attempt < 70` 型迴圈），沿用。

### D3 位址空間

為避免從站位址衝突，每個套件使用自己的從站實例與 Unit ID 1。原先用字串當位址（如 `interlock-test-Source`）的測試，改為 `holding:<number>` 形式的位址並以 helper 回傳對照。

### D4 BACnet

BACnet 路徑已有 `bacnet-ip.mjs` 與 xUnit 的 BACnet 從站，不需新做。

### D5 前端「無讀值」顯示

共用一個小元件／函式，輸入點位狀態（有無位址、模組連線狀態、有無最新值）輸出 `{ text: '無讀值', reason }`，原因文字固定為「通訊位址未建立」「模組離線」「尚未讀到」。放在 `shared` 或 `features/equipment/model`（由實作時依既有分層決定，不新增跨 feature 的耦合）。數值格式化函式遇到 `null` 一律回傳此結果，不回傳 `0` 或 `--`。

### D6 規格落點

- `scada-workspaces` 是已歸檔的主規格，用 MODIFIED 修改「操作員監控總覽」。
- `equipment-points`、`equipment-point-roles` 等相關需求中，`equipment-points` 只存在於進行中的 `add-equipment-point-mapping`，不在 `openspec/specs/`。比照專案先前做法：不替它寫衝突的 delta，改在本設計與提案列為開放問題 Q1，由使用者決定後再一併更新相關變更。
- 「產品不得有內建模擬訊號」與「無讀值要說明原因」為跨模組規則，新增 `real-readings-only`；測試規則另立 `test-fixtures`，避免把測試規範塞進產品能力。

## 步驟 2 檢查（與其他進行中變更）

已執行 `openspec validate --all --strict`，並搜尋 `openspec/changes/*`（排除 archive）：

- 純測試措辭：`build-scada-v1` tasks 3.2c（含兩個續項）與 6.3 的「協定模擬器」「使用模擬器」，本變更改為「模擬從站」（語意相同，且與本變更方向一致）。
- 已使用「NModbus 模擬從站」：`add-screen-realtime-updates` 3.1、`add-equipment-point-mapping` 8.1，無須修改。
- 與 ③ 模擬值衝突：`add-equipment-point-mapping` 的 `equipment-points` 需求「預覽與模擬」及其情境「以模擬檢查警報設定」、`add-point-signal-inversion` spec 與 tasks 2.3。列為 Q1。
- 圖例頁：`scada-workspaces` 主規格「設備與狀態圖例預覽」的「模擬啟停與回授」等示範。列為 Q2。
- `add-frontend-data-layer` 3.7／3.8 已規劃以 API 取代能源、可靠度、排程與紀錄的示範資料，與本變更的「待後端移除」方向一致，移除時機以其任務為準。
- 沒有其他變更使用 `/api/simulator`。

## Risks / Trade-offs

- BDD 改走真實 Modbus 路徑，採集週期與連線重試可能拉長測試時間，也可能出現埠號競爭。對策：每套件獨立從站與埠 0、沿用既有輪詢上限，並在任務 2.x 逐模組跑完整 BDD 比較耗時。
- 移除前端假值後，部份頁面在後端未完成前會顯示「無讀值」或空狀態，畫面看起來較空。這是預期結果，由 Q4 決定示範資料何時移除。
- 資料庫遷移（Q3）影響已安裝的環境，需要在遷移說明與升級文件記載。
- `IPointReader` 移除後，若日後有新協定需要共用讀取介面，再由使用端依 AGENTS.md 的小型介面原則重新定義。

## Open Questions

見 proposal.md「開放問題」Q1 至 Q4；實作前需先取得使用者決定。任務 3.x 依 Q3、任務 4.x 依 Q1、Q2、Q4。
