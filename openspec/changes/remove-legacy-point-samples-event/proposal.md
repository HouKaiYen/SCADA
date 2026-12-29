## Why

系統仍在開發初期，前端早已全面採用畫面訂閱（`SubscribeScreen` / `ScreenPointSamplesChanged`），沒有任何舊版客戶端。目前後端為了舊連線相容，仍對未呼叫過 `SubscribeScreen`／`UnsubscribeScreen` 的連線廣播全域 `PointSamplesChanged`，導致前端在尚未訂閱畫面、剛連上或重連的空窗收到未註冊事件並在主控台產生 `Warning: No client method with the name 'pointsampleschanged' found.`。

## What Changes

- **BREAKING** 移除後端全域 `PointSamplesChanged` SignalR 廣播與 `RealtimeSubscriptions.Connection.Scoped` 狀態。
- 未訂閱畫面的連線不再收到任何點位採樣推送；已訂閱畫面的連線維持接收 `ScreenPointSamplesChanged`。
- 警報相關通知（`AlarmsChanged`、`AlarmsAcknowledged`、`AlarmReactionsChanged`、`AlarmGroupsChanged`、`AlarmEvent`）維持不變。
- 更新 `docs/development/api-contracts.md` 與相關測試（`RealtimeUpdatesTests`、`acquisition.mjs`、`page-subscriptions.mjs`、`realtime-screens.mjs`）。

## Capabilities

### Modified Capabilities

- `realtime-monitoring`: 移除對舊版全域 `PointSamplesChanged` 點位通知的相容要求，改為只推送給已訂閱畫面的連線。

## Impact

- `src/Scada.Server/Modules/Realtime/RealtimeSubscriptions.cs`
- `src/Scada.Server/Modules/Realtime/RealtimeUpdates.cs`
- `tests/Scada.Server.Tests/Realtime/RealtimeUpdatesTests.cs`
- `web/tests/api/acquisition.mjs`
- `web/tests/api/page-subscriptions.mjs`
- `web/tests/api/realtime-screens.mjs`
- `docs/development/api-contracts.md`
