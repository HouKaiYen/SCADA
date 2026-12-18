# Proposal

## Why

Controller 公開 action 目前混用區塊與運算式主體，統一寫法可讓團隊更快閱讀並維護 HTTP 邊界。現有點位通知會讓不同頁面的客戶端重新查詢快照，應依使用者開啟的頁面縮小即時更新範圍。

## What Changes

- 統一現有與新增 HTTP Controller 公開 action 的區塊主體寫法，保留既有 HTTP 契約和授權。
- 提供按圖控頁面訂閱的 SignalR 點位變更，包含數值、品質及取樣時間。HTTP 提供初次載入、重連快照、歷史查詢、設定及寫入命令。
- 保留現行 SignalR 通知供既有客戶端使用。警報先沿用通知後讀取快照，攝影機維持授權 HLS。
- 交付後端與介面文件，使用本機 PostgreSQL 和模擬點位驗證。正式 Web 畫面與手機 APP 的整合留待各自開發階段。

## Capabilities

### New Capabilities

- `realtime-monitoring` 提供授權的圖控即時點位訂閱及重新同步契約。

### Modified Capabilities

無。

## Impact

影響 HTTP Controllers、採集模組、SignalR Hub、開發規範、API 文件及本機 BDD。Controller 分層沿用 `migrate-api-to-controllers`。訂閱授權沿用圖控讀取規則，並與角色權限變更共用授權判定。
