# SCADA 術語表

每個領域概念只有一個英文名稱。前端功能資料夾、型別、組件與檔名照本表命名；表中沒有的概念先補表再寫程式。

- **後端**：模組目錄與模組名稱維持現狀，「後端現有名稱」欄只作對照；後端模組內的新類別沿用該模組既有用詞。
- **歷史名稱**：已公開的 API 路徑、資料表與欄位不更名，列在「保留的外部名稱」欄。
- **改名時機**：前端依本表的改名，在整理該功能時進行（先搬移、再改名，各一筆提交）。
- **命名形式**：型別、組件用 PascalCase（`CommunicationModule`），資料夾與非組件檔名用 kebab-case（`communication-module`），變數與函式用 camelCase。

## 案場與頁面

| 中文 | 英文 | 前端資料夾 | 前端型別（現有 → 改為） | 後端現有名稱 | 保留的外部名稱 |
|---|---|---|---|---|---|
| 案場 | Site | `site` | `SiteConfig` | — | — |
| 頁面（平面圖頁或系統圖） | Page | `site` | `SiteFloor` → `SitePage`；欄位 `floors` → `pages`、`floorId` → `pageId`（預覽資料讀取時轉換舊欄位） | `GraphicPage`、`PageInfo` | `scada_graphic_pages`、`/api/graphics` |
| 平面圖（頁面的底圖） | FloorPlan | `site` | `SitePlan` → `FloorPlan`；共用平面圖組件的圖片參數 `FloorPlanImage`（網址、寬高、替代文字）不改名（2026-12-16 使用者決定，避免與組件 `FloorPlan` 同名） | — | — |
| 子系統 | Subsystem | `subsystems` | `PreviewSubsystem` → `Subsystem` | — | — |

## 通訊

| 中文 | 英文 | 前端資料夾 | 前端型別（現有 → 改為） | 後端現有名稱 | 保留的外部名稱 |
|---|---|---|---|---|---|
| 通訊連線 | Connection | `communication` | `ModbusConnection`（不變） | `ModbusConnection` | `scada_modbus_connections` |
| 通訊模組 | CommunicationModule | `communication` | `ModbusModule` → `CommunicationModule`；`IoModule` → `AddressSource` | `Device`＋`ModbusDevice` | `scada_devices`、`scada_modbus_devices` |
| BACnet 設備 | BacnetDevice | `communication` | `BacnetDevice`（不變） | `BacnetDevice` | `scada_bacnet_devices` |
| 通訊位址 | Address | `communication` | `IoAddress` → `Address` | `Point`（非計算點）＋`ModbusPoint`／`BacnetPoint` | `scada_points`、`scada_modbus_points` |
| 原始值、讀取失敗 | RawValue、ReadFault | `communication` | `AddressReading`、`ReadFault`（不變） | `PointSample` | — |
| 資料型別（uint16…）與數值換算 | RegisterFormat、NumberConversion | `communication` | `RegisterFormat`（不變）；換算方式新增 `NumberConversion`，點位的數值解碼為 `{ kind: 'number' }` 加上它（2026-12-16 使用者決定移到通訊，② 原始值換算表與 ③ 解碼共用） | `RegisterFormat` | — |
| 採集 | Sampling | — | — | `SamplingWorker`（原 `PointSampler`，任務 5.1 改名） | — |

## 設備與點位

| 中文 | 英文 | 前端資料夾 | 前端型別（現有 → 改為） | 後端現有名稱 | 保留的外部名稱 |
|---|---|---|---|---|---|
| 設備 | Equipment | `equipment` | `Equipment`（不變）；`IoData` → `EquipmentData`（設備與點位，連同點位綁定的通訊模組與位址） | `Device`（舊模型；`add-equipment-point-mapping` 新增 `Equipment`） | — |
| 點位 | Point | `equipment` | `IoPoint` → `Point` | `Point`（計算點） | `scada_points` |
| 解碼 | Decoding | `equipment` | `Decode` → `Decoding`、`NumberDecode` → `NumberDecoding` | `PointDecodingRule` | — |
| 電表、水表 | Meter | `equipment`（資料定義與 ③ 電表欄位）、`energy`（能源畫面的預覽） | `MeterKind`、`MeterItem`（不變）（2026-12-16 使用者決定：電表是設備資料的一部分） | — | — |
| 模擬值 | Simulation | `equipment` | `Simulation`、`SimEntry`（不變） | `SimulatedPointDriver` | — |
| 點位額度 | PointQuota | `licensing` | — | `PointQuota` | `PUT /api/equipment/{id}/points` |
| 設備設定檔 | DeviceTemplate | `device-templates`（原 `device-files`） | `DeviceTemplate`（不變） | — | — |

## 監控與操作

| 中文 | 英文 | 前端資料夾 | 前端型別（現有 → 改為） | 後端現有名稱 | 保留的外部名稱 |
|---|---|---|---|---|---|
| 警報 | Alarm | `alarms` | `Alarm`、`AlarmEvent`（不變） | `AlarmRule`、`AlarmEvent` | `scada_alarm_*` |
| 歷史儲存 | History | `equipment`（點位設定的一部分） | `PointHistory`、`SamplingDefaults`（不變） | — | — |
| 圖控 | Graphics | `graphics` | `GraphicLayout`（不變） | `GraphicPage`、`Marker` | — |
| 攝影機 | Camera | `cameras`（監視圖控為 `surveillance`） | `VideoSource`、`Camera`（不變） | `CameraStream` | — |
| 點位總表 | PointBoard | `point-board` | `PointBoard`（不變） | — | — |
| 排程 | Schedule | `schedules` | `Schedule`（不變） | `ManagedSchedule`、`EquipmentSchedule` | — |
| 控制目標（排程與連動可控制的點位與動作） | ControlTarget | `control-targets` | `Catalog`、`CatalogPoint` → `ControlTargetCatalog`、`ControlTarget` | — | — |
| 連動 | AutomationRule | `automation` | `AutomationRule`（不變） | `EquipmentInterlockRule`、`Interlock*` | `/api/control/interlocks` |
| 控制紀錄 | ControlHistory | `control-history` | `ControlEntry`、`ControlCommand`（不變） | `EquipmentControlAudit` | — |
| 操作紀錄 | OperationLog | `operation-log` | `OperationRecord`（不變） | `AuditEvent` | `/api/audit` |
| 能源 | Energy | `energy` | `MeterCard`、`VirtualMeter`（不變） | `Meter*`、`Demand*` | — |
| 可靠度 | Reliability | `reliability` | `ReliabilityBinding`（不變） | `ReliabilityBinding` | — |
| 帳號、角色 | Account、Role | `accounts` | `Account`、`Role`（不變） | `Account`、`AccessRole` | — |
| 軟體授權 | License | `licensing` | `LicenseDocument`（不變） | `OfflineLicense` | — |
| 系統設定（主機狀態、開機自動啟動、重新啟動） | SystemSettings／SystemHost | `system-settings` | `HostStatusView` | —（啟動設定存於 `startup.json`） | `/api/host-status`、`/api/startup-setting`、`/api/server-restarts` |

## 共用詞

| 中文 | 英文 | 用法 |
|---|---|---|
| 建置流程的一個步驟畫面 | Page（組件後綴） | `CommunicationPage`；步驟本身的設定資料仍叫 `SetupStep` |
| 預覽 | Preview | 只用於「畫面預覽功能」（例如 `EquipmentPreview`），不作為「示範版」的意思 |
| 示範資料 | Demo | `demoReadings` 等，正式版改接後端時移除 |
