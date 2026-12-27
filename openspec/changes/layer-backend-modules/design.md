## Context

後端是單一程式，模組以資料夾與命名空間區分。模組互相呼叫是正常的，問題在沒有方向。2026-12-27 以實際引用計算：違反下列分層的反向呼叫約 26 組，主要來自 Acquisition、Equipment、Realtime 與 Accounts。

## Goals / Non-Goals

**Goals:** 每個模組的呼叫方向固定且可自動檢查；通訊只負責連線、讀取與寫入。

**Non-Goals:** 不拆成多個程式或服務；不改功能、網址、資料表；不調整前端。

## Decisions

### 1. 六層

| 層 | 模組 |
|---|---|
| 6 流程與彙整 | Sampling、DataImport、CommunicationStatus、Screens、Reports、ConfigVersions、HistoryRetention |
| 5 業務功能 | Alarms、EquipmentControl、Energy、Graphics、Cameras、PointTrends、Reliability |
| 4 案場與設備 | Site、Equipment |
| 3 通訊 | Communication、Communication/Modbus、Communication/Bacnet |
| 2 點位 | Points（點位、解碼、讀值紀錄）、Realtime（即時推送的內容是點位讀值，可使用 Points，Points 不可使用 Realtime） |
| 1 共用基礎 | Accounts、Audit、EditLocks、Licensing |

點位在通訊之下：通訊位址與模組設定都存在點位的資料表上，通訊需要知道點位，點位不需要知道以哪種協定讀取。

每個通訊協定各為一個模組，共用的讀取約定、失敗原因與模擬設備放在 Communication 最上層；新增協定時只加一個資料夾。若合為一個模組，最上層會超過單一資料夾 15 個檔案的上限。

替代方案：各模組各自獨立、只以事件溝通。單一程式與單一資料庫下，會多出大量轉接程式且交易難以維持，不採用。

### 2. 反向呼叫的處理順序

1. 放錯位置的型別移到使用者共同的下層（例如案場時區、每輪間隔的範圍）。
2. 下層需要上層執行動作時，下層定義介面、上層實作並註冊（例如刪除設備時移除警報規則、清除版面）。維持在同一筆交易內執行。
3. 不為了通過檢查而複製程式或以字串代替型別。

### 3. 模組的對外入口

其他模組只使用一個模組最上層的型別與資料表類別（`Data`）。子資料夾依功能區分，是模組內部。2026-12-27 有 148 處直接使用子資料夾，其中 60 處是帳號的角色與訪客權限，本來就供全部模組使用，移到 Accounts 最上層即可；其餘依分層調整時一併處理。只屬於單一功能的 Controller 跟著功能放，不必移到最上層。小模組（約 10 個檔案以內）不必分資料夾。

資料表類別允許跨模組讀取：共用同一個資料庫，查詢需要直接連結多張表，改成逐一經服務取得會多次查詢。

### 4. 自動檢查

以現有的 ArchUnitNET 測試檢查，先加檢查再搬移，處理期間不會再增加。尚未處理的反向呼叫、互相呼叫與直接使用內部型別列成清單，清單只能縮短：清單外的新違反會失敗，已解決卻仍列著也會失敗。完成時清單為空並移除，之後任何違反都直接失敗。

編譯後常數只剩數值，型別檢查看不到，因此另外檢查原始碼的 `using`；2026-12-27 以此多找出稽核與帳號互相使用、點位解碼使用取樣常數兩處。

### 5. 資料庫

型別移動會改變模型快照中的名稱，資料表與欄位不變。以「沒有待產生的遷移內容」確認，不新增遷移。

## Risks / Trade-offs

- [搬動檔案多，容易與其他工作衝突] → 期間不同時進行其他後端功能；依模組分批提交，每批可建置並通過測試。
- [以介面取代直接呼叫時漏註冊] → 註冊由既有的服務建立檢查與整合測試確認。

## 附錄：2026-12-27 的反向呼叫

以 3120c20f 計算，數字是當時試排的層級，僅供起步參考；以分層測試的結果為準。「→」左邊是下層，右邊是上層，後面是「使用到的型別←使用它的檔案」。

- Accounts1 → Equipment3: EquipmentItem←RoleGrantConfigurations/RoleAccess/RoleService; EquipmentPoint←RoleAccess
- Accounts1 → Site3: SiteSubsystemPage←RoleAccess; SiteConfiguration←RoleAccess; InternalNetworks←RoleAccess; SiteInternalNetwork←RoleAccess; SiteSubsystem←RoleAccess; SiteConfigurationService←RoleService
- Acquisition根3 → 取樣5: SimulatedPointDriver←AcquisitionModule/AcquisitionService; IPointReader←AcquisitionModule; SamplingProgress←AcquisitionModule; SamplingWorker←AcquisitionModule
- Acquisition根3 → 匯入5: DeviceImportService←AcquisitionModule; DeviceImports←AcquisitionModule
- 通訊2 → Points3: Device←BacnetAuditTargetNames/BacnetConfigurationService/BacnetDeviceConfiguration/ModbusDeviceConfiguration; Point←BacnetAuditTargetNames/BacnetConfigurationService/BacnetObjectService/BacnetReadingsService; DeviceCategory←BacnetConfigurationService
- 通訊2 → 取樣5: RoundPause←BacnetConfigurationRules/BacnetDevice/BacnetDeviceConfiguration/ModbusConnection
- 通訊2 → 通訊狀態5: DeviceLink←BacnetConfigurationService/ModbusConfigurationService
- 通訊2 → Acquisition根3: IModuleReadings←BacnetReadingsService/ModbusReadingsService; AddressReading←BacnetReadingsService/ModbusReadingsService
- 解碼3 → 取樣5: SamplingWorker←PointDecoder
- 讀值3 → Energy4: MeterCatalog←PointHistory/RecordedPoints; MeterSamplingDefaults←PointHistory
- Acquisition根3 → Alarms4: SamplingRound←ReadingWatch
- Alarms4 → Screens5: ScreenPointCache←AlarmGroupService
- Energy4 → Screens5: IScreenResolver←EnergyModule; IContentScreenResolver←MeterScreenResolver; PageContent←MeterScreenResolver; ScreenPointCache←MeterService
- Equipment3 → Graphics4: GraphicPage←AlarmTargetRules; PointBoardLayout←AlarmTargetRules; GraphicEquipmentMarker←EquipmentService/EquipmentPlacementService; GraphicPointMarker←EquipmentPlacementService
- Equipment3 → Alarms4: IPointAlarmRules←PointAlarmRules; AlarmSnapshots←StateAlarmText; AlarmRuleRemoval←EquipmentService/EquipmentPointService/EquipmentPointStore; AlarmRule←EquipmentPointStore; AlarmSource←EquipmentPointStore; AlarmGroupMember←EquipmentPointStore; AlarmGroupRevision←EquipmentPointStore; AlarmGroup←EquipmentPointStore
- Equipment3 → Energy4: DemandSheddingSettings←EquipmentService
- EquipmentControl4 → 取樣5: SimulatedPointDriver←EquipmentControlService/SimulatedControlWriter
- Licensing1 → EquipmentControl4: ScheduleDefinitionRules←LicenseWorker
- Licensing1 → Points3: Point←PointQuota
- Realtime1 → 通訊2: ReadingFault←DiagnosticWorker
- Realtime1 → Screens5: DiagnosticScreen←DiagnosticWorker/RealtimeHub; OverviewService←OverviewWorker; Overview←OverviewWorker; ScreenPointService←RealtimeHub/RealtimeUpdates; ScreenPointCache←RealtimeUpdates
- Realtime1 → Acquisition根3: AddressReading←DiagnosticWorker; IModuleReadings←DiagnosticWorker
- Realtime1 → 讀值3: PointSample←IRealtimeUpdates/RealtimeUpdates
- Site3 → Graphics4: GraphicPage←SiteChangeImpactReader
- Site3 → Cameras4: Camera←SiteChangeImpactReader; CameraService←SiteChangeImpactReader
- Site3 → ConfigVersions5: ConfigVersionPlan←SiteConfigurationStore
