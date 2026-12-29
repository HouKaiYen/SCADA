## Why

即時分析每 10 秒才更新一次，現場看不出負載變化。趨勢視窗固定每 10 秒重讀歷史，與歷史資料實際多久存一筆無關。

## What Changes

- 即時分析改為每 1 秒更新。
- 點電表卡片開啟的趨勢視窗，改依歷史資料的儲存週期重新讀取。
- 歷史趨勢回應新增 `refreshSec`：本次查詢量測點位中最短的儲存週期（秒）。
- 歷史趨勢可選資料間隔，預設依時間範圍自動選擇，瞬時量折線跨過缺資料的區間。
- X 軸刻度依實際資料間隔對齊，折線每筆有效值顯示圓點，滑過時顯示數值。
- 電表與水表歷史趨勢提供近 15 分鐘、近 1 小時與近 6 小時。
- 歷史趨勢在 X 軸數字區以最新資料、在 Y 軸數字區以可見資料的中位數為縮放錨點，繪圖區沿起始拖曳方向平移。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `energy-usage-analysis`: 即時分析與趨勢視窗的更新間隔。

## Impact

`GET /api/meters/{id}/history`、`GET /api/virtual-meters/{id}/history`（預設範圍可指定 `step`，回應帶 `refreshSec`）、能源管理前端。不改資料庫。資料間隔與折線規則定義在進行中的 `add-energy-meter-insights` 的 `meter-history-trend`。
