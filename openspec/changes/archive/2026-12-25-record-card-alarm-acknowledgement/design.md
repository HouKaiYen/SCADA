## Decisions

- 以 `GET /api/alarms?state=active` 的 `triggeredPointIds` 對應點位，排除已復歸的事件；沿用 `AlarmEvent`／`AlarmsChanged` 觸發的重新讀取。
- 同一點位多則事件取最高等級，確認按鈕送出該點位全部未確認事件；群組事件由任一成員確認即整則確認。事件沒有分級時，群組格沿用群組等級，其他格子比照一般。
- 停用、離線與警報開關關閉的點位照原樣呈現，優先於警報事件。
- 依賴方向：`graphics` 透過 `alarms/index.ts` 的 `usePointAlarms` 取得狀態；`shared/floor-plan` 只接收點位上的狀態欄位。
- 確認不做樂觀更新，伺服器接受並重新讀取清單後才顯示已確認。

## Risks / Trade-offs

- 群組事件的觸發點位只增不減，個別成員恢復後，整則事件復歸前仍標示該成員。
