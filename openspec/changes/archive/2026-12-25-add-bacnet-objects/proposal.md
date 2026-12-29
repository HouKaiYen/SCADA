# Proposal

## Why

② 通訊連線的 BACnet/IP 區只能檢視寫死的示範資料，並指示使用者到 ③ 設定位址，但 ③ 只能分配 Modbus 位址，因此 BACnet 設備無法建立也無法使用。後端已有 BACnet/IP 設備與物件的資料結構及讀寫驅動，缺少的是設定流程。

## What Changes

- ② 可新增、編輯、刪除 BACnet/IP 設備（名稱、IP、連接埠），取代原本的唯讀列示。
- 每台設備可維護物件清單：選擇物件類型並輸入編號範圍，或匯入 CSV／貼上廠商點表；可填備註並顯示使用情形。
- ③ 的位址挑選器與位址檢查納入 BACnet 物件，分配後依物件類型決定解碼方式、是否可控制、狀態文字、單位與警報，不需設定暫存器資料型別。
- 畫面提供物件類型說明，讓不熟悉 BACnet 的工程人員能依廠商點表填寫。

- 設備控制入口以優先權 8 寫入 BACnet 物件，並可「交還設備自動控制」（寫入 NULL）。
- 通訊狀態 API 與頁面納入 BACnet 設備，可停用與恢復。

本次先完成前端預覽（資料存於瀏覽器），伺服器端保存、控制寫入與通訊狀態列為後續任務。

不在本次範圍：自動搜尋設備（Who-Is）與讀取物件清單、BACnet 路由器後方的 MS/TP 設備、COV 訂閱、Present_Value 以外的屬性、BACnet 內建警報與排程。

## Capabilities

### New Capabilities

- `bacnet-objects`：BACnet/IP 設備與物件的維護，以及物件分配為設備點位的規則。

### Modified Capabilities

- `communication-status`（`add-communication-status-page`）：加入 BACnet 設備的狀態與停用。

## Impact

- 前端：`web/src/features/communication/`（BACnet 設備區）、`web/src/features/communication/`（物件規則與面板）、`web/src/features/equipment/`（位址挑選器、位址檢查、點位編輯、預覽資料）。
- 後端（後續任務）：沿用 `scada_bacnet_devices`、`scada_bacnet_points` 與 `BacnetDriver`，新增設定 API、控制寫入與通訊狀態；設備加啟用欄位，控制紀錄的對象種類加 `release`（一個遷移）。
- 與 `add-communication-connections`：該變更的「BACnet/IP 設備位址列示」需求改由本變更定義。
- 與 `add-equipment-point-mapping`：沿用其設備、點位、警報與預覽規則，只補上 BACnet 物件作為來源。
