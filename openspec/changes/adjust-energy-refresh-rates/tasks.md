# Tasks

- [x] 1.1 即時分析改為每 1 秒更新；以 `EnergyAnalysis.test.tsx` 驗證。
- [ ] 2.1 歷史趨勢回應新增 `refreshSec`，更新 OpenAPI 與前端型別；以 `web/tests/api/energy-history.mjs` 驗證。
- [ ] 2.2 趨勢視窗依 `refreshSec` 重新讀取；以 `MeterHistoryDialog.test.tsx` 驗證。
- [ ] 2.3 依時間範圍自動選擇資料間隔並可手動指定；以 `MeterPeriodTests`、`MeterHistoryDialog.test.tsx`、`meter-history.test.ts`、`energy-history.mjs` 驗證。
- [ ] 2.4 連接瞬時量折線，保留缺資料的空值；以 `TrendChart.test.tsx`、`MeterHistoryDialog.test.tsx`、`energy-history.mjs` 驗證。
