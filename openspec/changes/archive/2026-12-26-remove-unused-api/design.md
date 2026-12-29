## Context

以「前端程式碼與情境測試是否呼叫」逐一比對後端端點，再對照規格判斷去留。

## Goals / Non-Goals

**Goals**
- 同一份設定只有一個寫入入口。
- 移除後，現行功能的行為與測試涵蓋不減少。

**Non-Goals**
- 不改變任何畫面的操作方式。
- 不移除模擬協定與 `/api/simulator`（先前決定保留）。

## Decisions

1. **移除條件**：畫面未使用，且已有現行 API 提供相同功能。
2. **保留的端點**：畫面未直接使用，但有獨立用途。
   - `GET /api/health`：部署與監看服務狀態。
   - `PUT /api/simulator/{address}`：模擬來源。
   - `GET /api/points/{id}/latest`：單一點位目前值，供診斷。
   - `GET /api/alarms/{id}`：單筆警報與攝影機播放位置。
   - `GET /api/reliability/equipment/{id}/report`：可指定期間的明細。
   - `GET /api/control/schedules/{id}/occurrences`：未來執行時間。
   - 攝影機串流與預覽：畫面以組合網址使用。
3. **資料表**：`scada_point_bindings` 仍供模擬來源使用，保留。`scada_alarm_rules`、`scada_point_decoding` 由設備點位與警報群組使用，保留。
4. **稽核**：`point.activation`、`point.rebind`、`point.binding-import`、`point.decode` 的中文名稱保留，舊紀錄仍讀得懂。
5. **卸載判斷**：重播與回饋補算移除，實際執行使用的逐步判斷保留並改名為 `DemandSheddingRules`；原重播的單元測試改為直接逐步呼叫同一個判斷。
6. **測試資料**：情境測試需要的警報規則與換算點位以共用函式直接寫入資料庫。

## Risks / Trade-offs

- 兩張資料表的既有內容會隨遷移刪除 → 現行畫面從不寫入，試用資料庫兩表皆為 0 筆；更新前仍先備份。
- 不再能以歷史需量試算卸載設定 → 目前沒有畫面提供；日後需要時依現行判斷另做。
