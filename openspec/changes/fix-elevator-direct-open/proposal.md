## Why

監控區電梯頁只讀瀏覽器記憶體內既有的設備資料，沒有向伺服器讀取，也沒有訂閱即時讀值。直接以網址開啟、重新整理或以操作員登入時，看不到電梯或讀值停在舊值。

## What Changes

- 電梯頁開啟時讀取全部電梯的設備與讀值，並接收即時推送。
- 即時介面新增「整個子系統」的畫面；電梯頁同時列出各頁面的電梯，而一條連線只能訂閱一個畫面。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `realtime-monitoring`: 可訂閱整個子系統的設備。

## Impact

- 後端：`Modules/Screens` 新增一種畫面解析；沒有資料庫變更。
- 前端：`features/elevator`、`features/equipment` 的畫面查詢。
