# Proposal

## Why

工程建置流程的 ② 通訊連線目前只有建置中說明。資料庫已有 Modbus TCP 連線、Modbus RTU 匯流排與站號、BACnet/IP 設備位址的結構，但沒有任何 HTTP API 或畫面可以建立、查看這些通道，只能直接寫資料庫。工程人員開站時需要先建好通訊通道，③ 建設備時才能選擇通道並填寫站號。

## What Changes

- ② 通訊連線提供已建立的通訊清單，分為 Modbus TCP（閘道或直連的 TCP IO 設備）、Modbus RTU 匯流排與 BACnet/IP 設備三區，顯示連線參數、掛載設備數、通訊狀態，並可展開查看掛載的設備與站號。
- 可新增、編輯與刪除 Modbus TCP 連線及 Modbus RTU 匯流排；連線新增盤名以便辨識所在盤體。建立後不可變更通訊類型；仍有設備掛載的連線不可刪除。
- BACnet/IP 位址屬於設備，於 ③ 設備與點位設定；② 只唯讀列出 BACnet/IP 設備位址與狀態。
- 通訊狀態依掛載設備點位的資料品質彙總為正常、部分中斷、中斷或無資料。
- 連線資料保存在伺服器端資料庫，新增 API；僅管理員與工程人員可讀寫，修改記錄稽核。
- 本次先完成預覽畫面（資料暫存於瀏覽器），API 與資料庫串接列為後續任務。

不在本次範圍：測試連線、逾時與重試設定（目前固定 1 秒）、站號與 BACnet 位址的編輯（屬 ③）、BACnet BBMD／外部裝置註冊。

## Capabilities

### New Capabilities

- `communication-connections`：Modbus TCP 連線與 Modbus RTU 匯流排的維護、通訊清單與狀態彙總、BACnet/IP 設備位址的唯讀列示，以及相關 API 與權限。

### Modified Capabilities

## Impact

- 資料庫：`scada_modbus_connections` 新增 `name`（盤名）欄位（既有資料以主機:埠或 COM 埠回填），TCP 主機與埠組合唯一。
- 後端：Acquisition 模組新增連線 Controller 與服務（`/api/acquisition/connections`），沿用 `AccountsModule.Import` 與稽核標記。
- 前端：新增 `web/src/features/communication/`，於 `EngineeringSetup` 的 ② 顯示；`setup-steps.ts` 的 ② 改為「可設定」並更新說明項目。
- 與 `add-engineering-setup-flow`、`add-equipment-point-roles` 的關係：③ 建設備時選擇本功能建立的通道並填寫站號或 BACnet 位址。
