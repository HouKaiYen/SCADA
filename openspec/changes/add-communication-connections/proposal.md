# Proposal

## Why

工程建置流程的 ② 通訊連線需要讓工程人員依接線圖或 IO 表，先建好通訊通道、通訊模組與每個模組用到的通訊位址，③ 再把位址分配給設備點位。資料庫已有 Modbus 連線與站號的結構，但沒有 HTTP API 或畫面可以維護，而且站號綁在設備上，無法表達一顆 IO 模組同時服務多台設備的接線方式。

## What Changes

- ② 列出 Modbus TCP（閘道或直連 TCP 設備）、Modbus RTU 匯流排與 BACnet/IP 設備，顯示連線參數、模組數與通訊狀態；可新增、編輯（類型固定）與刪除連線，連線以 IP 與連接埠或 COM 埠辨識，不另設名稱。
- 新增「通訊模組」：連線下的站號（IO 模組、PLC、電表），維護名稱與 Unit ID；改 Unit ID 一次即套用到該模組所有位址。
- 新增「通訊位址」：以 Modbus 參考位址（00001、10001、30001、40001）輸入與顯示，可加入範圍或匯入 CSV／貼上，可填備註並顯示使用情形；新位址預設不啟用、不計點位額度。
- 通訊由後端既有 NModbus 驅動執行，只採集被設備點位使用的位址。
- 位址表顯示每個位址的原始值：位元為 0／1、暫存器為 16 進位，讀取失敗時顯示原因（逾時、例外碼、模組離線）；滑鼠移到暫存器值上列出自此位址起各資料型別 × 低字組在前／位元組交換的換算值。展開時對模組所有位址臨時診斷讀取，不存歷史、不計額度。
- 狀態依已啟用位址的資料品質彙總到模組與連線。
- 資料保存在伺服器端資料庫，僅管理員與工程人員可讀寫，修改記錄稽核。

不在本次範圍：測試連線、逾時與重試設定（目前固定 1 秒）、批次讀取最佳化、BACnet/IP 設備與物件（屬 `add-bacnet-objects`）。設備與點位分配屬 `add-equipment-point-mapping`。

## Capabilities

### New Capabilities

- `communication-connections`：Modbus 連線、通訊模組與通訊位址的維護、通訊執行與狀態彙總，以及相關 API 與權限。

### Modified Capabilities

## Impact

- 資料庫：`scada_modbus_connections` 的 TCP IP 與連接埠組合唯一；通訊模組沿用既有 `scada_devices`＋`scada_modbus_devices`（以新的設備類別「通訊模組」區分）；通訊位址沿用既有原始點位（`scada_points` 非計算點＋`scada_modbus_points`），`scada_points` 新增 `note`。
- 後端：Acquisition 模組新增連線、模組、位址 API（`/api/acquisition/...`），沿用 `AccountsModule.Import` 與稽核標記；採集只讀取啟用的位址，沿用 NModbus 讀取方式。
- 前端：`web/src/features/communication/` 與 `web/src/features/io/`（模組、位址面板），於 `EngineeringSetup` 的 ② 顯示。
- 與 `add-equipment-point-mapping`：③ 從本功能的位址分配點位，並在分配時啟用位址、檢查點位額度。
