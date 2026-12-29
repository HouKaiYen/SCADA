## Why

設備點位、警報群組、需量卸載與能源分析改版後，早期的 API 仍留在伺服器，畫面已不使用。其中點位改綁、解碼、批次啟用與建立警報規則是第二條寫入路徑，會繞過設備點位的檢查。前端也留有沒人使用的函式、樣式與匯出。

## What Changes

- **BREAKING** 移除已被取代的 API：
  - `PATCH /api/points`、`/api/points/{id}/binding`（含 `modbus`、`bacnet`、`changes`）、`/api/points/{id}/references`、`/api/point-binding-imports`：由設備點位與點表匯入取代。
  - `/api/points/{id}/decoding`、`/api/point-decoding-previews`、`/api/equipment/{id}/point-previews`：由設備點位的儲存取代，儲存時已做相同檢查。
  - `POST /api/alarm-rules`、`GET /api/alarm-rules/{id}`、`GET /api/alarm-source-points`：由設備點位的警報設定與警報群組取代。
  - `/api/energy/points/{id}/usage`：由電水表歷史、期間用量與計費用量取代。
  - `/api/energy/demand-shedding/previews`、`/runs`：需量卸載已依實際需量執行並記錄事件，沒有畫面使用重播。
- 刪除兩張只供上述 API 使用的資料表：`scada_point_binding_changes`、`scada_demand_simulation_runs`。
- 移除前端沒人使用或只剩測試使用的函式、型別、樣式、色票與多餘匯出；連動的判斷只在伺服器執行。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `api-architecture`: 預覽與兩段式匯入改以現行 API 為例，並規定同一份設定只有一個寫入入口。

## Impact

- 後端 Points、Acquisition、Alarms、Energy、Equipment 模組與一份資料庫遷移；OpenAPI 文件與前端型別。
- 外部入口允許清單移除對應路徑，不新增任何路徑。
- 直接呼叫上述 API 的外部程式會收到 404 或 405；目前沒有已知的外部使用者。
