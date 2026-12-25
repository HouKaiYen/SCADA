# Proposal

## Why

營運人員目前看不到「哪條通訊連線、哪個模組斷了、為什麼斷」。工程區的通訊連線清單只有工程人員能讀，狀態只有「中斷／部分中斷」，沒有原因與時間，也無法在現場維修時暫時停止某條連線的輪詢，避免斷線設備拖慢整輪取樣與持續產生錯誤資料。

## What Changes

- 新增監控頁「通訊狀態」：列出每條通訊連線與其模組，顯示狀態（正常／異常／已停用／狀態未知）、摘要數量、異常排最前，不出現橫向捲軸。入口為「監控總覽」下方的連結，不是子系統。
- 異常分四種原因並顯示開始時間與最近一次成功通訊時間：連線失敗、連線逾時、Modbus 通信異常（例外碼與說明）、部分點位異常（N/M）。
- 連線與模組可「停用／恢復」，一次點擊即生效、不需確認。工程人員與具控制權限的操作員可操作，檢視者唯讀。停用後該範圍停止輪詢，影響的點位品質為「已停用」，並記錄稽核。
- 後端新增唯讀資源 `GET /api/communication-status`（任何已登入者可讀）與 `PATCH /api/communication-status/connections/{id}`、`PATCH /api/communication-status/modules/{id}` 修改啟用狀態。
- 後端取樣依啟用狀態略過停用的連線與模組，並追蹤每次讀取失敗的原因與時間。
- 前端以伺服器資料取代範例的瀏覽器停用紀錄。BACnet 設備的狀態與停用改由 `add-bacnet-objects` 4.3 提供。

## Capabilities

### New Capabilities
- `communication-status`: 通訊狀態監控頁、異常原因分類、連線與模組的停用／恢復，以及對應 API、權限與稽核。

### Modified Capabilities
<!-- 無：add-communication-connections 的工程頁狀態彙總（正常／中斷／部分中斷）維持不變，兩處用途不同。 -->

## Impact

- 後端：`ModbusConnection`、`ModbusDevice` 新增 `Enabled` 欄位與 EF 遷移（含中文註解）；`ModbusDriver` 將讀取失敗分類；新增通訊健康追蹤（記憶體）；`SamplingWorker` 略過停用範圍並寫入品質 `disabled`；新增 `CommunicationStatusController`／服務；稽核操作 `acquisition.connection.disable`、`acquisition.connection.enable`、`acquisition.module.disable`、`acquisition.module.enable`。
- 前端：`features/communication` 狀態頁改接 API；`features/operation-log` 新增操作名稱；`app` 路由與監控總覽連結。
- API：OpenAPI 契約新增上述路徑。
- 與其他 change 的關係：`add-communication-connections`（工程頁連線／模組／位址維護）不衝突，兩者共用連線與模組資源但讀取路徑不同；工程頁 `GET /api/acquisition/connections` 仍僅工程人員可讀。
- 範圍外：BACnet 狀態與停用（由 `add-bacnet-objects` 提供）、停用期間的控制寫入、通訊失敗警報、狀態歷史保存（重新啟動伺服器後狀態與最近成功時間從頭累積）。
