## REMOVED Requirements

### Requirement: Existing monitoring contracts

**Reason**: 系統仍在開發初期，已無舊版全域 `PointSamplesChanged` 客戶端，前端全面採用畫面訂閱（`SubscribeScreen` / `ScreenPointSamplesChanged`）。保留此相容要求會讓未訂閱連線持續收到未註冊事件並產生主控台警告。

**Migration**: 所有客戶端改用 `SubscribeScreen(screen)` 並監聽 `ScreenPointSamplesChanged`；警報通知契約維持不變。

## ADDED Requirements

### Requirement: 僅對已訂閱畫面推送點位更新

即時介面 SHALL 只對已訂閱畫面的連線推送 `ScreenPointSamplesChanged`，不再廣播全域 `PointSamplesChanged` 點位通知。警報通知 SHALL 繼續送給所有符合授權條件的登入連線，不受畫面訂閱影響。

#### Scenario: 未訂閱連線不接收點位廣播

- **WHEN** 登入連線尚未呼叫 `SubscribeScreen` 或已呼叫 `UnsubscribeScreen`，且後端寫入新的點位採樣
- **THEN** 該連線不會收到 `PointSamplesChanged` 或 `ScreenPointSamplesChanged`，仍可接收授權的警報通知

#### Scenario: 已訂閱連線持續接收畫面更新與警報

- **WHEN** 登入連線已訂閱某個畫面，且後端寫入該畫面的點位採樣與警報變更
- **THEN** 該連線收到 `ScreenPointSamplesChanged` 與警報通知
