## Context

`RealtimeSubscriptions.Connection` 目前包含 `bool Scoped = false`，用來區分「尚未呼叫過 `SubscribeScreen` 或 `UnsubscribeScreen` 的舊連線」與「已改用畫面訂閱的連線」。`RealtimeUpdates.PointSamplesChangedAsync` 會把 `PointSamplesChanged` 廣播給所有 `!Scoped` 且非訪客的連線。

前端 `web/src/shared/realtime/connection.ts` 只監聽 `ScreenPointSamplesChanged`、`ScreenSnapshotRequired`、`OverviewChanged` 與 `ModuleReadingsChanged`，不再監聽 `PointSamplesChanged`。舊的 `SubscribePage`、`PagePointSamplesChanged`、`PageSnapshotRequired` 也早已移除。

## Goals / Non-Goals

**Goals:**
- 移除全域 `PointSamplesChanged` 廣播與 `Scoped` 旗標，消除初期不必要的新舊版本相容邏輯與主控台警告。
- 保持 `ScreenPointSamplesChanged` 與所有警報通知行為不變。

**Non-Goals:**
- 不修改警報事件推送機制。
- 不修改前端 `connection.ts` 既有的畫面訂閱與重連流程（前端本就不需要註冊空 handler 吞掉舊事件）。

## Decisions

1. **直接在後端移除 `PointSamplesChanged` 而非在前端註冊空 handler**：避免保留無用的相容程式碼與多餘的網路廣播。
2. **簡化 `RealtimeSubscriptions.Connection`**：移除 `Scoped` 欄位，只保留 `Principal` 與 `Screen`。`Select(id, screen)` 直接更新 `Screen`。
3. **API 整合測試改驗證畫面訂閱與不送舊事件**：
   - `acquisition.mjs` 保留採集流程驗證（`verifyAcquisition`），不再等待 `PointSamplesChanged`。
   - `page-subscriptions.mjs` 與 `realtime-screens.mjs` 中原本的未訂閱連線（`unsubscribed` / `legacy`）改為斷言不會收到 `PointSamplesChanged` 與 `ScreenPointSamplesChanged`。

## Risks / Trade-offs

- 若有外部腳本仍依賴全域 `PointSamplesChanged` 通知，需改為呼叫 `SubscribeScreen` 並監聽 `ScreenPointSamplesChanged`。目前儲存庫內無任何其他使用端。
