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

前端雛形已在 `web/src/features/io/` 完成畫面（設備步驟、位址挑選器、點位編輯、解碼、反向、讀寫與實際值、圖示浮動視窗、警報、預覽與逐點模擬、位址檢查），規則以 Vitest 驗證；`shared/floor-plan` 新增 `DeviceCard` 數值列與 `SetpointInput`。

## Goals / Non-Goals

**Goals:**
- 介面維持雛形不變，資料改由後端提供；通訊以既有 NModbus 驅動能正常執行為基本要求。
- 盡量沿用採集、解碼、點位 ID、換址、額度、警報、控制入口與稽核等既有流程。

**Non-Goals:**
- BACnet 物件分配、多 DI 組合解碼畫面、暫存器位元寫入、AO 步距與上下限、批次讀取最佳化。

## Decisions

### 1. Equipment 與設備點位

- `scada_equipment`：`id`、`name`、`subsystem_id`、`floor_id`（引用 `add-site-floor-config` 的樓層）、`icon`、`run_point_id`、`revision`。
- 設備點位為 `scada_points` 的計算點（`IsCalculated = true`，不計額度），`Point.DeviceId` 指向其主要來源所屬的模組 Device，既有以 DeviceId 查詢點位的程式不需改寫。設備相關設定存在 `scada_equipment_points`：`point_id`（PK）、`equipment_id`、`display_order`、`icon`、`off_text`、`on_text`、`unit`、`writable`、`actual_point_id`、`alarm`（JSON）。
- 解碼沿用 `scada_point_decoding`：數值→`Registers`、暫存器位元→`RegisterBit`、代碼→`CodeMap`；新增 `Direct` 模式（單一位元來源直接輸出）；`Direct` 與 `RegisterBit` 新增 `Invert`。小數位、倍率來源沿用 `DecimalPlacesSource`／`MultiplierSource`。
- 換位址＝更新解碼規則的 `Sources`，點位 ID 不變，歷史沿用。

替代方案：讓原始點直接屬於 Equipment。一個暫存器拆多個位元、或一個原始點同時作為小數位來源時無法表達，且模組改站號需逐一修改，不採用。

### 2. 位址啟用與額度

分配（發布）時把引用到的原始點設為 `Enabled`，並沿用 `PointActivation` 的額度檢查（整批不部分啟用）；超額時整批發布失敗。原始點不再被任何設備點位或來源引用時設為不啟用。

### 3. 控制設定入庫與寫入編碼

- `scada_point_controls`：`point_id`（設備點位）、`actions` JSON（由狀態文字產生，例如 `{"啟動":1,"停止":0}`）、`feedback_point_id`（實際值）、`feedback_timeout_ms`、`priority` 沿用設備層設定。`EquipmentControlService` 改從資料庫讀取，appsettings 的同名設定於遷移時匯入後停用。
- 寫入：控制入口接收工程值或動作，依設備點位解碼找到原始點，換算原始值：`Direct` 套用 `Invert`；`Registers` 逆算 `raw = value / (10^(−decimals) × multiplier)`（倍率或小數位取自來源時讀其最新值，無效則拒絕），依格式與字序編碼。
- `ModbusDriver` 新增多暫存器寫入（`WriteMultipleRegisters`），單一暫存器仍用 `WriteSingleRegister`，Coil 用 `WriteSingleCoil`。
- 手動控制授權資源由 Device 改為 Equipment；既有授權依遷移對應表轉換。

### 4. 警報

點位警報發布時建立或更新對應的 `AlarmRule`（名稱＝警報文字、類別＝子系統、優先級：重大 1、一般 3、提示 5、頁面＝設備所在圖控）與 `AlarmSource`。`AlarmSource` 新增 `condition`（`equals`、`above`、`below`）與 `threshold`；`ActiveValue` 保留給 `equals`。`AlarmMonitor` 依條件判斷，資料品質無效時沿用既有「資料不完整」處理。數位條件以解碼後的邏輯值判斷，因此反向點位不需特別處理。

### 5. 圖控標記

`Marker` 的設備綁定改為 `EquipmentId`；讀取 API 的 `devices` 區塊改為 equipment，包含點位顯示設定、控制設定與運轉狀態點位。卡片依點位類型決定圖示磚、數值列或控制區（前端已實作）。

### 6. API

- `GET /api/equipment?subsystem=&floor=`、`POST /api/equipment`、`PUT`／`DELETE /api/equipment/{id}`。
- `GET /api/equipment/{id}/points`：點位與設定、修訂號。
- `POST /api/equipment/{id}/points/preview`：驗證並回傳差異（衝突、缺暫存器、來源、額度）。
- `PUT /api/equipment/{id}/points`：帶修訂號整批發布，衝突 409，額度不足 409，驗證錯誤 400。
- `GET /api/points/{id}/latest` 沿用，供預覽的實際讀值。
- 讀取設備點位設定使用 `AccountsModule.Import`；控制沿用既有控制入口與授權。

### 7. 遷移既有資料

1. 每個既有 Device 標為通訊模組（類別 `communication-module`），並建立同名 Equipment（子系統依原類別對應、樓層留空待工程人員補齊）。
2. 為保留圖控、警報、排程、連動與歷史的引用，既有原始點的點位 ID 改作設備點位（轉為計算點，解碼為 `Direct`）；另建新的原始點承接其 `ModbusPoint` 綁定，作為通訊位址並維持啟用。
3. 圖控標記、`manual-control` 授權由 Device 對應到新建的 Equipment。
4. appsettings 控制設定匯入 `scada_point_controls`，`FeedbackPointId` 轉為實際值。

## Risks / Trade-offs

- [遷移改變點位與原始點的對應] → 以既有點位 ID 作為設備點位保留所有引用與歷史；遷移前自動備份，BDD 驗證引用不變。
- [控制設定由 appsettings 移入資料庫] → 遷移後 appsettings 同名設定停用並在啟動時記錄警告，避免兩處設定不一致。
- [AO 逆算的四捨五入] → 依原始型別取整，寫入後讀回比對實際值；BDD 以 NModbus 模擬從站驗證 uint16 與 float32。
- [警報規則由點位自動產生，與既有通用警報群組並存] → 點位警報為單點規則；群組仍由 ⑤ 警報設定，群組可引用設備點位。

## Migration Plan

與 `add-communication-connections` 一起部署：先執行資料庫遷移（含上述轉換與自動備份），再部署後端與前端。回退時還原備份與應用程式版本。

## Open Questions

- 既有 Device 對應到子系統的規則：由設備類別代碼對應 ① 的子系統，無法對應者標為待確認，在 ③ 列出提示工程人員補齊。
