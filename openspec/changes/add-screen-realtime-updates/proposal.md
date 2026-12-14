# Proposal

## Why

現有即時推送只以單一圖控頁（`slug`）訂閱，警報只廣播「有變動」。前端範例的監控總覽、點位總表、能源管理卡片都不是單一平面圖頁，涵蓋不到；彈窗、警報聲與自動跳頁也需要知道是哪一則警報、什麼等級、跳到哪裡。2026-12-14 比對前端範例後，使用者決定擴充為「畫面訂閱」並推送完整警報事件。

## What Changes

- 即時訂閱改以「畫面」為單位：子系統頁面（平面圖頁與點位總表）、能源管理電表頁與水表頁、監控總覽。伺服器依畫面與帳號權限算出點位，只推送該畫面的變化。
- 監控總覽推送各子系統的狀態彙總與需量卸載卡片的需量，而非逐點資料。
- 警報發生、確認、復歸時推送完整事件：等級、警報文字、位置、跳轉網址、是否由連動觸發，依連線可查看的頁面過濾。前端以此觸發彈窗、警報聲與自動跳頁，不必再重抓清單。
- 既有的頁面訂閱與舊版通知繼續提供，直到前端全部改用畫面訂閱。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `realtime-monitoring`：新增畫面訂閱、總覽狀態彙總與警報事件推送。此能力定義於未歸檔的 `standardize-controller-and-realtime-api`，本變更以新增需求擴充，須在其歸檔後再歸檔。

## Impact

- 後端：`Modules/Realtime`（`RealtimeHub`、`RealtimeSubscriptions`、`RealtimeUpdates`）、`AlarmMonitor` 與警報 API、權限查詢（`RoleAccess`）。
- 前端：監控各畫面改用畫面訂閱；`auto-jump.ts` 的 BroadcastChannel 預覽來源改為警報事件推送。
- 依賴：`add-site-floor-config`（頁面）、`add-equipment-point-mapping`（設備點位、警報快照）、`add-point-board-pages`（總表內容）、`add-subsystem-graphics`（能源卡片）、`add-scada-role-permissions`（子系統授權）。
