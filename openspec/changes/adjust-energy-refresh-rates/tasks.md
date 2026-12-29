# Tasks

- [x] 1.1 即時分析改為每 1 秒更新；以 `EnergyAnalysis.test.tsx` 驗證。
- [x] 2.1 歷史趨勢回應新增 `refreshSec`，更新 OpenAPI 與前端型別；以 `web/tests/api/energy-history.mjs` 驗證。
- [x] 2.2 趨勢視窗依 `refreshSec` 重新讀取；以 `MeterHistoryDialog.test.tsx` 驗證。
- [x] 2.3 依時間範圍自動選擇資料間隔並可手動指定；以 `MeterPeriodTests`、`MeterHistoryDialog.test.tsx`、`meter-history.test.ts`、`energy-history.mjs` 驗證。
- [x] 2.4 連接瞬時量折線，保留缺資料的空值；以 `TrendChart.test.tsx`、`MeterHistoryDialog.test.tsx`、`energy-history.mjs` 驗證。
- [x] 2.5 X 軸依實際資料間隔標示，折線有值的每點皆顯示圓點與滑鼠提示；以 `TrendChart.test.tsx`、`MeterHistoryDialog.test.tsx` 驗證。
- [x] 2.6 歷史趨勢新增近 15 分鐘、近 1 小時、近 6 小時；以 `MeterPeriodTests`、`MeterHistoryDialog.test.tsx`、`energy-history.mjs` 驗證。
- [x] 2.7 X 軸數字區以最新資料縮放，Y 軸數字區以可見資料的中位數縮放，繪圖區拖曳依起始方向鎖定單軸；以 `TrendChart.test.tsx`、`MeterHistoryDialog.test.tsx` 驗證。
