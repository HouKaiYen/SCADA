## Why

「警報」步驟的「發生時的反應」（閃爍與通知、聲音、自動切到圖控）目前只存在設定當下的瀏覽器。工程人員在一台電腦設定後，其他監控電腦不會跟著改；同一個警報在 A 電腦閃爍、在 B 電腦沒有任何提醒，現場也看不出原因。2026-12-24 使用者試用時就遇到這個情況。

## What Changes

- 「發生時的反應」改存伺服器，全案場共用一份，修改後立即套用到所有已開啟的監控畫面，不必重新整理。
- 只有工程人員可以修改；修改列入操作紀錄的設定變更。
- 還沒讀到設定或讀取失敗時使用預設反應，不會因此沒有提醒。
- **BREAKING**：各瀏覽器原本存的反應設定不再使用，也不會自動上傳；上線後從預設值開始，由工程人員確認一次。
- 「警報自動跳頁」開關維持每台瀏覽器各自決定。

## Capabilities

### New Capabilities

- `alarm-reactions`: 各等級警報發生時的反應設定、共用範圍、即時套用與預設值。

### Modified Capabilities

無。閃爍與通知的呈現方式見 `add-screen-realtime-updates` 的 `realtime-monitoring`；自動切換的條件見 `add-alarm-jump-targets`，兩者的規則不變，只是改讀共用的設定。

## Impact

- 後端：`Alarms` 模組新增資料表、讀取與修改 API；`Realtime` 新增一個推送事件；操作紀錄。
- 前端：`features/alarms` 的反應設定改由查詢快取提供，`AlarmPage`、`AlarmMonitor`、`AutoJumpSwitch`、`useAutoJump` 改用同一來源。
- 取代 `add-frontend-data-layer` 3.6 的「反應設定」；`add-config-versions` 的「警報設定」包含此設定；`add-always-on-monitoring` 的訪客依此設定提醒，讀取端點列入訪客可讀的範圍。
