# Tasks

## 1. 畫面訂閱

- [x] 1.1 `SubscribeScreen` 與畫面解析器：子系統頁面（含點位總表的跨子系統點位）、能源電表與水表頁；逐點權限過濾、解析快取與內容變更時的 `ScreenSnapshotRequired`。以單元測試驗證各畫面的點位集合與權限過濾。
  - 進度（2026-12-18）：子系統頁面畫面 `page:{subsystemId}:{pageId}` 的解析（設備、點位、不含通訊位址）與頁面授權過濾已完成；點位總表、能源電表與水表頁、解析快取與 `ScreenSnapshotRequired` 尚未做。
  - 進度（2026-12-23）：`SubscribeScreen`／`UnsubscribeScreen`、`IScreenResolver`（子系統頁面、舊版圖控頁）、點位集合快取（`ScreenPointCache`，權限每次檢查）與內容儲存後清除快取並送 `ScreenSnapshotRequired`（`ScreenContentInterceptor`，交易提交後才清除）已完成並有單元測試。剩點位總表與能源電表／水表頁的解析器：須等 `add-point-board-pages` 2.x 與能源表設備的後端完成。
  - 進度（2026-12-24 核對）：保持未勾選。缺：(1) 點位總表解析器（跨子系統點位與逐點子系統可見過濾）及其單元測試，後端尚無頁面類型與總表版面（add-point-board-pages 2.1–2.4 未完成）；(2) `energy:electric`、`energy:water` 解析器（含虛擬電表成員）及其單元測試，後端尚無能源表設備；(3) 子系統頁面的單點標記（另外放置的點位）不在解析範圍，同樣依賴 add-point-board-pages 2.4。其餘（子系統頁面的設備點位、權限過濾、解析快取、`ScreenSnapshotRequired`）已有程式與單元測試。
  - 進度（2026-12-25）：`energy:electric`、`energy:water` 解析器與快照完成（`MeterScreenResolver`），以 `web/tests/api/energy-live.mjs` 驗證快照、推送、設定變更與權限；頁面與電表頁共用 `IContentScreenResolver`。點位總表已隨 add-point-board-pages 完成。
  - 進度（2026-12-25 再核對）：點位總表的警報群組格子帶出成員點位（`realtime-screens.mjs` 已驗證）。保持未勾選，缺：有帳號者的逐點子系統查看權過濾；此項與 `add-point-board-pages` 設計「以總表頁面查看權限為準」相反，待使用者決定（見 design 的 Risks）。
  - 完成（2026-12-25）：使用者定案「看得到總表就看得到上面全部讀值」，有帳號者不需逐點過濾；訪客仍只看開放的子系統。
- [x] 1.2 `ScreenPointSamplesChanged` 推送與 `GET /api/screens/{screen}/snapshot`，`SubscribePage(slug)` 改走同一管線。新增 `web/tests/api/realtime-screens.mjs`，以 `npm --prefix web run test:bdd` 驗證規格「畫面訂閱」情境：總表跨子系統、無權點位不推送、能源電表頁、切換畫面、未授權訂閱被拒。
  - 進度（2026-12-18）：`GET /api/screens/{screen}/snapshot` 已完成並於 `equipment-points.mjs` 驗證（操作員可讀、無通訊位址、含讀值、未授權 403、頁面不存在或不屬於子系統 404）；`ScreenPointSamplesChanged` 推送與 `SubscribeScreen` 尚未做。
  - 進度（2026-12-23）：`ScreenPointSamplesChanged` 推送完成，`SubscribePage(slug)` 改為 `graphics:{slug}` 畫面走同一管線（事件名稱不變）。`web/tests/api/realtime-screens.mjs` 已驗證：無權點位不推送、切換畫面、未授權訂閱被拒、內容變更要求重新讀取快照、撤權後停止推送。剩「總表跨子系統」與「能源電表頁」情境，隨上述解析器補上。
  - 進度（2026-12-24 核對）：保持未勾選。缺：規格情境「總表含其他子系統的點位」（含無權點位不推送）與「能源管理電表頁」的推送、測試，以及這兩種畫面的 `GET /api/screens/{screen}/snapshot`（目前只接受 `page:`），皆依賴 1.1 缺少的解析器。其餘情境已由 `realtime-screens.mjs`、`page-subscriptions.mjs` 驗證。
  - 進度（2026-12-25 再核對）：總表、能源電表頁的快照與推送已完成並有測試（`realtime-screens.mjs` 含跨子系統點位、`energy-live.mjs`）。保持未勾選，只缺「無權查看的點位」情境，待 1.1 的查看權決定。
  - 完成（2026-12-25）：`realtime-screens.mjs` 驗證只有總表子系統權限的操作員收得到全部點位。
- [x] 1.3 監控總覽彙總 `OverviewChanged`（子系統狀態與需量卸載），一秒合併。於 `realtime-screens.mjs` 驗證離線設備數與未確認警報數更新、只含可查看的子系統。
  - 進度（2026-12-24）：`overview` 畫面訂閱、`GET /api/screens/overview/snapshot`、`OverviewChanged`（未確認警報數、離線設備數、`state` 為 normal／abnormal，只含可查看的子系統，每秒合併、有變化才推送）已完成，`realtime-screens.mjs` 已驗證。保持未勾選，缺：需量卸載的目前需量與階段，後端只有卸載模擬、沒有即時需量來源，`loadShedding` 固定為 null。

## 2. 警報事件推送

- [x] 2.1 `AlarmWorker` 與確認 API 在發生、確認、復歸時推送 `AlarmEvent`（事件快照、跳轉網址、連動規則名稱），依可查看頁面過濾；保留 `AlarmsChanged`。擴充 `web/tests/api/alarms.mjs` 驗證三種事件內容、無權連線收不到、撤權後不再收到。
  - 進度（2026-12-24）：發生、確認、復歸的 `AlarmEvent` 推送、依頁面查看權過濾（沒有所在頁面者依子系統查看權）與 `AlarmsChanged` 保留已完成，`alarms.mjs` 已驗證。保持未勾選，缺：(1) 連動規則名稱 `rule`：後端連動尚不會產生警報（`add-automation-rules`），事件沒有此欄位；(2) 跳轉網址目前只用預設目標（設備所在頁面，沒有頁面的子系統開子系統畫面，沒有設備時為 null）：點位與設備的 `alarmTarget`（`add-alarm-jump-targets` 3.1）與警報群組的點位總表尚未保存於後端。

## 3. 前端串接

- [ ] 3.1 監控的子系統頁面、點位總表、能源管理與總覽改用畫面訂閱，斷線重連時重新讀取快照。在瀏覽器以 NModbus 模擬從站驗證讀值即時更新與切換畫面。
  - 進度（2026-12-18）：子系統頁面已改用快照並每 5 秒輪詢更新（`pageScreensQuery`）；改為 `SubscribeScreen` 推送、點位總表、能源管理與總覽尚未做。
  - 進度（2026-12-23）：子系統頁面改用 `SubscribeScreen` 推送，移除 5 秒輪詢；切換頁面、`ScreenSnapshotRequired` 與斷線恢復時重新讀取快照，推送依版本合併（`subscribeScreen`、`useScreenSubscription`、`applyScreenChanges`），有單元測試。尚未做：瀏覽器以 NModbus 模擬從站實測、點位總表、能源管理與總覽（依賴 1.1、1.3）。
  - 進度（2026-12-23 瀏覽器實測）：以假 Modbus TCP 從站（埠 15020）接到空調 3F 設備，確認改暫存器與線圈後頁面即時更新且沒有輪詢請求；切到 4F 再回 3F 各讀一次快照並顯示期間變更的值；從站停止後點位顯示離線。斷線重連未實測（重啟伺服器後登入失效被導回登入頁），僅有單元測試。
  - 進度（2026-12-24 總覽）：監控總覽改用 `overview` 快照與 `OverviewChanged`（斷線恢復重讀快照），子系統卡片顯示狀態、警報、未確認與離線設備；總覽、即時警報與警報歷史改用 `GET /api/alarms` 並隨 `AlarmEvent`／`AlarmsChanged` 重讀，移除示範警報。連線啟動前訂閱的畫面於第一次連上後補訂閱。保持未勾選，缺：點位總表與能源管理（依賴 1.1 的解析器）、瀏覽器實測。
  - 進度（2026-12-24 核對）：保持未勾選。缺：點位總表、能源管理、監控總覽改用畫面訂閱（目前只有子系統平面頁呼叫 `useScreenSubscription`），以及斷線重連重新讀取快照的瀏覽器實測。
  - 進度（2026-12-25）：程式已完成：子系統頁面與點位總表（同一頁面畫面）、能源電表與水表頁、監控總覽皆使用畫面訂閱並在恢復連線時重讀快照；總覽的需量或階段改變時卡片重讀狀態（事件與命令結果仍定期讀取）。保持未勾選，尚缺瀏覽器驗收。
- [ ] 3.2 彈窗、警報聲與自動跳頁改由 `AlarmEvent` 觸發，取代 `auto-jump.ts` 的 BroadcastChannel 預覽來源。在瀏覽器驗證重大警報彈窗並跳頁、他人確認後停止警報聲。（2026-12-25 進度：已改由 `AlarmEvent` 觸發並移除 BroadcastChannel；瀏覽器驗證操作員在總覽自動跳頁、他人確認後通知消失、卡片確認同步。警報聲停止只有單元測試，待實際聽聲音。）
  - 進度（2026-12-24）：彈窗、重複警報聲與自動跳頁已改由 `AlarmEvent` 觸發並移除預覽來源，試播只在本畫面呈現反應；有單元與元件測試。已在瀏覽器以模擬從站驗證：停在總覽時重大警報約 4 秒內彈窗並跳到所在頁面，他人確認後彈窗自動關閉，總覽在確認後維持異常、恢復後才正常。使用者觸發測試時看到瀏覽器分頁顯示正在播放聲音，但當時沒有耳機，未實際聽到。保持未勾選，缺：由使用者聽過，確認會重複響、音量與間隔合適，且自己或他人確認後停止。

## 4. 驗收

- [x] 4.1 執行 web 的 lint、typecheck、test、format、build、test:bdd 與 `dotnet build SCADA.slnx`、`dotnet test`、`openspec validate --all --strict`，全數通過。（2026-12-25 全部通過：前端 1501 項、整套 BDD 287 項、伺服器單元 465 項。）

## Workflow follow-up

- 依賴 `add-site-floor-config`、`add-equipment-point-mapping`（事件快照）、`add-point-board-pages`、`add-subsystem-graphics`、`add-scada-role-permissions` 的後端完成後進行。`add-alarm-jump-targets` 任務 3.2 由本變更 2.1、3.2 完成。
