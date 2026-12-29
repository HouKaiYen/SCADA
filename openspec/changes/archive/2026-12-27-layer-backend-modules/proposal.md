## Why

後端以模組分類，但沒有規定誰可以呼叫誰：20 個模組（把 Acquisition 依用途拆開計算）有 25 組互相呼叫，修改一邊可能影響另一邊。Acquisition 也同時放了通訊、解碼、歷史讀值、匯入與取樣流程，通訊無法單獨理解與測試。

## What Changes

- 模組分成六層，上層可呼叫下層，下層不可呼叫上層；同層不可互相呼叫。
- Acquisition 拆開：通訊獨立為 Communication，其下 Modbus、BACnet 各為一個模組；解碼與讀值移入 Points；取樣獨立為 Sampling；設備匯入與點表獨立為 DataImport；通訊狀態併入上層彙整。
- 下層需要通知上層時，由下層定義小型介面，上層實作。
- 模組最上層放對外入口（註冊、共用的 Controller、供其他模組使用的 Service、介面與型別），其他模組不直接使用子資料夾內的型別。
- 加入自動檢查，違反分層或直接使用其他模組內部時測試失敗。
- 功能、畫面、網址、權限、資料表與資料都不變。

## Capabilities

### New Capabilities

- `backend-module-layers`：後端模組的分層、呼叫方向與對外入口。

### Modified Capabilities

無。

## Impact

- 後端 `src/Scada.Server/Modules/` 的資料夾、命名空間與註冊。
- `tests/Scada.Server.Tests/Architecture/`、`docs/development/code-organization.md`。
- 資料庫模型快照只有型別名稱改變，不產生資料表變更。
