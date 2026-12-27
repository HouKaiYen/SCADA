## Why

每日清理過期歷史時，系統對每個點位各查詢一次、再各刪除兩次。10 萬個點位要向資料庫查詢 30 萬次，後端啟動後與每天各忙好幾分鐘，占用約三顆處理器核心，也讓畫面更新變慢；多數點位其實沒有過期資料。

## What Changes

- 一次找出有過期資料的點位，只處理這些點位；讀值、每小時統計與記錄時段都分批刪除。
- 保存年數、保留期限前最後一筆、可靠度累計與刪除結果都不變。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `history-retention`：每日刪除的工作量依過期資料量決定，不隨點位數增加查詢次數。

## Impact

- 後端：`Modules/HistoryRetention/ExpiredSamples.cs`。
- 沒有資料庫結構、API 與畫面變更。
