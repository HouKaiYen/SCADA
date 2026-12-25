# Design

## Context

- `RealtimeHub` 提供 `SubscribePage(slug)`／`UnsubscribePage()`，`RealtimeUpdates` 依 `GraphicsService.PagePointsAsync(slug)` 過濾並推送 `PagePointSamplesChanged`；失敗時送 `PageSnapshotRequired`。未訂閱頁面的舊連線收全域 `PointSamplesChanged`，警報只廣播 `AlarmsChanged`。
- 頁面授權以 `RoleAccess.CanViewPageAsync(slug)` 判斷；`add-scada-role-permissions` 改為子系統授權後，頁面可見性由頁面所屬子系統決定。
- 新圖控以 `{subsystemId}-{pageId}` 為 `GraphicPage.slug`（`add-subsystem-graphics`），點位總表內容存於同一版面（`add-point-board-pages`）；能源管理沒有頁面。（2026-12-24 更新：識別方式改為子系統與頁面兩欄，見 `normalize-table-relations`）
- 前端預覽以 BroadcastChannel 模擬警報事件（`auto-jump.ts`），即時讀值為示範資料。

## Goals / Non-Goals

**Goals:**
- 一種訂閱機制涵蓋所有監控畫面，沿用既有的伺服器端點位計算、授權檢查與快照收斂。
- 警報事件足以驅動彈窗、聲音與自動跳頁。

**Non-Goals:**
- 手機推播通知、警報聲檔管理。
- 工程區的即時讀值（③ 預覽沿用 `GET /api/points/{id}/latest`）。例外：② 位址原始值使用本變更的訂閱管線（`diagnostic` 畫面），推送內容與讀取方式由 `add-communication-connections` 定義。

## Decisions

### 1. 畫面識別

`SubscribeScreen(screen)`，`screen` 為字串：

| 畫面 | 識別 | 點位來源 |
|---|---|---|
| 子系統頁面 | `page:{subsystemId}:{pageId}` | 該頁設備、單點標記、照明開關；點位總表為格子的點位、設備點位與群組成員 |
| 能源管理 | `energy:electric`、`energy:water` | 該類型的表設備點位；虛擬電表的成員 |
| 監控總覽 | `overview` | 不推點位，推狀態彙總（見決策 3） |
| ② 位址診斷 | `diagnostic:{moduleId}[,{moduleId}…]` | 不推點位，推模組位址的原始值（`ModuleReadingsChanged`，限工程角色，見 `add-communication-connections` 決策 5b） |

伺服器以畫面解析器（`IScreenResolver`，依畫面種類各一個實作）算出點位集合並快取，畫面內容儲存時清除快取並對該畫面的連線送 `ScreenSnapshotRequired`。點位逐一依帳號權限過濾：子系統頁面先檢查頁面可見，點位總表另檢查每個點位所屬設備的子系統可見。

既有 `SubscribePage(slug)` 保留為 `page` 畫面的舊入口，前端全部改用後移除（與 `add-subsystem-graphics` 移除舊 slug 圖控同時）。

替代方案：
- 能源、總覽、點位總表改用輪詢：延遲與請求量較大，兩套機制並存，不採用。
- 依子系統推送全部點位：流量大，跨子系統的總表需同時訂閱多個，不採用。

### 2. 推送內容

`ScreenPointSamplesChanged { screen, changes: [{ pointId, value, quality, sampledAt, version }] }`，欄位沿用 `PagePointSamplesChanged`；快照 API 依畫面提供（`GET /api/screens/{screen}/snapshot`），以 `version` 收斂。

### 3. 總覽彙總

`OverviewChanged { subsystems: [{ id, unacknowledged, activeAlarms, offlineEquipment, state }], loadShedding: { demandKw, stage } | null }`。採集或警報變化後重新計算，同一秒內合併為一次推送，只含帳號可查看的子系統；`state` 在 `activeAlarms`（未恢復或未確認的警報，與 `GET /api/alarms?state=active` 相同定義）或 `offlineEquipment` 大於零時為 `abnormal`（2026-12-24 決定：確認不代表恢復）。需量卸載需能源管理的查看權。

`loadShedding`（2026-12-25）：`demandKw` 為需量來源目前功率（讀不到為 null，取到小數一位），`stage` 為目前已卸載的最高階段（沒有卸載為 0）；沒有設定需量來源、帳號不能查看能源管理或訪客時整個為 null。前端在需量或階段改變時讓卡片重讀狀態；卡片的事件與命令結果不在推送內容內，原有的定期讀取保留。

### 4. 警報事件

`AlarmEvent { id, change: "raised" | "acknowledged" | "recovered", level, text, subsystemId, pageId, pageName, equipmentName, raisedAt, href, rule?, acknowledgedBy?, acknowledgedAt? }`。內容取自 `add-equipment-point-mapping` 的事件快照；`href` 由 `alarm-jump-targets` 的目標規則產生。推送對象為所有已連線、可查看該頁面的連線（與訂閱的畫面無關），撤權或登出的連線不再收到。`AlarmsChanged` 保留給舊客戶端。`GET /api/alarms` 的每筆事件附與推送相同規則的 `href`，清單的「跳到圖控」與打開自動跳頁開關時使用。

前端彈窗與警報聲只在監控區（與自動跳頁開關同範圍）：依本機瀏覽器的「發生時的反應」設定，沒有分級的警報比照一般等級；任何人確認後停止，復歸不停止；可「關閉」只停止本機提醒。斷線恢復時依即時清單移除已確認的提醒，不補彈斷線期間發生的警報。

前端尚無後端來源的內容不放示範資料：需量卸載卡片顯示「未啟用」空狀態。跳轉網址由伺服器依點位、設備與群組的設定決定（`add-alarm-jump-targets`），推送與警報清單使用同一份結果。

替代方案：維持只通知「有變動」，前端重抓清單後比對新警報。多一次往返，前端要自行比對差異，不採用（2026-12-14 決定）。

## Risks / Trade-offs

- [總表上其他子系統點位的查看權] → 以總表頁面的查看權為準，看得到總表就看得到全部內容（2026-12-25 使用者定案，與 `add-point-board-pages` 一致）；控制仍依點位所屬設備的權限，訪客只拿得到開放子系統的內容。
- [點位總表跨子系統，權限需逐點判斷] → 解析結果依角色快取，角色或總表變更時清除。
- [總覽彙總計算頻繁] → 以一秒合併，並只在狀態數字改變時推送。
- [舊 `SubscribePage` 與新 `SubscribeScreen` 並存期間行為不一致] → 兩者共用同一推送管線，`page` 畫面與舊入口結果相同；BDD 同時涵蓋兩者直到移除。

## Migration Plan

1. 部署後端，新舊訂閱並存。
2. 前端各監控畫面改用 `SubscribeScreen` 與 `AlarmEvent`。
3. 舊 slug 圖控移除時（`normalize-table-relations` 任務 4.1）一併移除 `SubscribePage` 與全域 `PointSamplesChanged`。
