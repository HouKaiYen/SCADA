## Why

圖例收在按鈕裡，單獨占去平面圖上方一整排，平面圖因此變小；照明頁的圖例又放在圖的下方，位置不一致。使用者 2026-12-27 要求平面圖越大越好，且每個用到平面圖的頁面都要在上方看到圖例。

## What Changes

- 圖例直接顯示在平面圖上方，不需點開；圖示只列當頁用到的設備，狀態一律列齊。
- 設備圖控、監視、照明與警報位置畫面使用同一種圖例。
- 縮減平面圖周圍的留白與照明頁上方的說明文字，把空間留給圖面。
- 照明圖面可分辨離線與關閉。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `scada-workspaces`: 當頁監控圖例的位置與內容；平面圖使用可用空間。

## Impact

- 前端：`shared/floor-plan`、`features/graphics`、`features/lighting`、`features/surveillance`、`features/alarm-location`。後端不變。
