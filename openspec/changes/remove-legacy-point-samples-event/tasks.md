## 1. 規格與文件

- [x] 1.1 更新 `docs/development/api-contracts.md`，移除全域 `PointSamplesChanged` 與舊連線相容說明，並執行 `openspec validate --all --strict`。

## 2. 後端實作與測試

- [x] 2.1 在 `tests/Scada.Server.Tests/Realtime/RealtimeUpdatesTests.cs` 新增單元測試，驗證未訂閱連線不收 `PointSamplesChanged`、已訂閱連線收到 `ScreenPointSamplesChanged`（先確認失敗）。
- [x] 2.2 移除 `RealtimeSubscriptions.Connection.Scoped` 與 `RealtimeUpdates.PointSamplesChangedAsync` 的 `PointSamplesChanged` 廣播，並更新過時註解。

## 3. 整合測試與驗證

- [x] 3.1 更新 `web/tests/api/acquisition.mjs`、`web/tests/api/page-subscriptions.mjs`、`web/tests/api/realtime-screens.mjs`，移除對全域 `PointSamplesChanged` 的正向依賴並確認未訂閱連線不收點位推播。
- [x] 3.2 執行後端測試與建置、前端相關檢查，並確認無殘留警告。

## 4. 伺服器重啟

- [x] 4.1 重建並重啟執行於 `http://localhost:50193` 的 `Scada.Server` 並確認健康回應。
