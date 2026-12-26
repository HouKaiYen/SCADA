## Why

溫度、壓力等一般數值目前只能逐筆查詢，看不出一天、一個月或一年的變化。智慧建築評估手冊 2024 年版的基本規定 2.3.1 要求監控平台提供日、月、年趨勢曲線，目前只有水電表具備。使用者 2026-12-27 決定優先補齊，取代先前「一般數值只查詢、不做曲線」的決定。

## What Changes

- 紀錄頁的「數值」分頁新增曲線檢視，可看單一點位的日、月、年趨勢，與原本的逐筆清單切換。
- 系統每小時整理一次各點位的最低、平均與最高值，使月、年曲線不必讀取全部原始讀值。
- 每小時整理的資料與原始讀值採用相同的保存年數。

## Capabilities

### New Capabilities

- `point-value-trends`: 一般數值的日、月、年趨勢曲線與每小時統計。

### Modified Capabilities

- `history-retention`: 刪除過期讀值時一併刪除過期的每小時統計。

## Impact

- 後端：`Modules/Acquisition` 新增每小時統計資料表、背景整理與趨勢 API；`Modules/HistoryRetention`。
- 前端：`features/operation-log` 的「數值」分頁，沿用 `shared/charts/TrendChart`。
- `openspec/specs/point-history-query` 的目的說明需改寫（原文寫明不提供曲線）；仍不提供多個點位比較。
- 預設不記錄的點位沒有曲線，需先在「資料儲存」選擇要記錄。
