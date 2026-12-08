# Proposal

## Why

現有模型把「站號」綁在設備上，點位只能屬於一台設備，無法表達一顆 IO 模組服務多台設備、一台設備的點位分散在多個模組的現場接線。點位意義以「角色」與角色目錄間接表達，工程人員難以理解；可控制、回授、警報與顯示設定分散在 appsettings、角色預設與警報規則，開站時無法在同一處設定並預覽結果。

## What Changes

- 新增「設備」（Equipment）：依 ① 啟用的子系統與配置的樓層建立，設定設備圖示與運轉狀態點位。
- 設備點位從 ② 建好的通訊位址分配：位址挑選器預設只列未使用位址，分配時啟用位址並檢查點位額度，可更換位址並保留點位 ID 與歷史。
- 點位解碼：數值（型別、字序、位元組交換、倍率、小數位，倍率與小數位可取自其他位址）、暫存器位元、代碼對照；數位點位可設定訊號反向。
- 讀寫：Coil 與 Holding Register 可設為可控制，並指定「實際值」點位確認控制結果；控制設定由 appsettings 移入資料庫。AO 以「調整後送出」寫入，寫入依解碼與反向換算原始值，多字組以 FC16 寫入。
- 顯示：數位與代碼點位設定狀態文字與點位圖示；數值點位只顯示名稱、數值與單位。
- 警報：每個點位設定條件（值為 1／0、高於／低於門檻、代碼等於）、文字與等級（重大、一般、提示，對應優先級 1／3／5）；警報規則擴充門檻條件。
- 設備點位編輯：發布前差異、修訂號衝突、異動紀錄；以監控相同元件預覽標記與卡片，未模擬顯示實際讀值，可逐點模擬。
- **BREAKING**：移除點位角色、角色目錄、依角色帶入顯示預設與依角色配對回授（`equipment-point-roles`），由本變更的設備點位設定取代；圖控設備標記改綁 Equipment。取代進行中的 `add-equipment-point-roles`。

不在本次範圍：BACnet 物件位址分配、多個 DI 組合解碼的畫面、暫存器位元的寫入、AO 的步距與上下限設定、批次讀取最佳化。

## Capabilities

### New Capabilities

- `equipment-points`：設備建立、點位與通訊位址分配、解碼與訊號反向、讀寫與實際值、狀態文字與圖示、點位警報、設備點位編輯與發布、預覽與模擬、匯入與備份。

### Modified Capabilities

- `equipment-point-roles`：點位訊號型別改由位址區段、讀寫與解碼推定；移除角色、角色目錄、顯示預設與覆寫、指令與回授配對、角色版的點位編輯、匯入與備份要求。
- `equipment-graphic-markers`：標記綁定 Equipment 並取設備圖示；狀態彙總依運轉狀態點位與實際值；卡片內容區分數位磚、數值列與控制；DO 開關與 AO 調整後送出皆顯示實際值。

## Impact

- 資料庫：新增 `scada_equipment`、`scada_equipment_points`（顯示、讀寫、實際值、警報設定、排序）、控制設定表；解碼規則新增直接位元模式與 `Invert`；警報來源新增條件類型與門檻；既有 Device 轉為通訊模組並建立對應 Equipment。
- 後端：Points、Acquisition/Decoding、EquipmentControl（控制設定入庫、寫入編碼、FC16）、Alarms（門檻條件、等級對應）、Graphics（標記綁 Equipment）、Accounts（手動控制授權資源改為 Equipment）、專案備份。
- 前端：`web/src/features/io/`（設備步驟、點位編輯、預覽、模擬）、`web/src/shared/floor-plan/`（`DeviceCard` 數值列、`SetpointInput`）。
- 依賴 `add-communication-connections`（模組與位址）、`add-site-floor-config`（子系統與樓層）、`add-engineering-setup-flow`（③ 步驟）。
- 取代 `add-equipment-point-roles`；其發布前差異與修訂號衝突檢查併入本變更。
