# Design

## Context

- 後端已有 `EquipmentInterlockRule`（`DefinitionJson` 為 `InterlockDefinition`：條件陣列＋全部／任一＋動作陣列）、`EquipmentInterlockWorker` 每 500 ms 讀取最新樣本並以 `WasTrue` 做邊緣觸發，只有「成立時」動作。
- `EquipmentCommandPriority` 以「連動＞手動＞排程」裁決同批待送命令，與使用者決定的「最後一次為準」衝突。
- 排程另有規格與頁面（`add-schedule-targets-and-control-history`），本變更不改排程編輯，只共用控制紀錄與衝突規則。

## Goals / Non-Goals

**Goals:**
- 一種規則資料結構（有向無環節點圖）同時支撐表單與節點兩種檢視。
- 評估器可在前端（試算、預覽）與後端（執行）得到相同結果。

**Non-Goals:**
- 通用運算節點、變數、迴圈；排程併入節點圖。

## Decisions

1. **規則定義為節點圖 v2**：`{ version: 2, nodes: [{id, config: {kind, …}, x, y}], edges: [{from, to, toPort}] }`（與前端 `rule-graph.ts` 同形狀）。節點種類：`point`、`alarm`（點位警報或群組）、`time`（時段）、`compare`、`and`、`or`、`not`、`sustain`、`offDelay`、`action`（控制點位或警報開關，含成立時與解除時的值）、`notify`（產生警報或只寫操作紀錄）。埠分「數值」與「布林」兩型，連線只允許同型。每個節點只有一個輸出埠；輸入埠依節點種類命名：`compare` 有 `a`（數值）與 `b`（數值，可不接，不接時用設定的固定值），`and`／`or` 的 `in` 可接多條，其餘節點為單一 `in`。連線省略埠時視為接到 `in` 或 `a`，讓預覽版只有 `{from, to}` 的資料可直接讀取。
   - 比較兩個點位（2026-12-14 決定）：例如回風溫度接 `a`、溫度設定值接 `b`；任一輸入不可用時為 `unknown`。表單檢視的比較對象可選「固定值」或「點位」。
   - 替代方案：表單樹狀 JSON 為主、節點只是顯示。被否決，因為節點檢視需能表示共用節點與多組動作。
2. **表單是節點圖的投影**：圖若為「每個動作節點只接一棵布林樹、無共用節點、每個 compare 的 `a` 接一個 point、`b` 不接或接一個 point」即可投影成表單；否則表單唯讀。表單編輯直接改圖，並以自動排列給新節點位置。
3. **v1 相容**：讀取舊 `InterlockDefinition` 時轉為 v2（每個條件 → point＋compare，MatchAll → and／or，動作 → action.onTrue），儲存時一律寫 v2。
4. **三值邏輯**：輸入不可用為 `unknown`；and 有 false 即 false、否則有 unknown 即 unknown；or 對稱；not(unknown)=unknown。整體 unknown 時維持前一狀態。前後端共用同一份測試向量（`tests/rule-vectors.json`）確保一致。
5. **持續與延後解除狀態**：每個 sustain／offDelay 節點的計時起點存於規則的 `RuntimeStateJson`，伺服器重啟時清空並以當下結果為起始，不補送。
6. **衝突改為受理順序**：移除 `EquipmentCommandPriority` 與依設備設定的來源優先順序（`EquipmentControl:Devices:{id}:Priority`）。控制服務依受理順序逐筆執行，先受理的命令結果仍為已寫入，以 `OverriddenById` 記錄之後以不同值覆蓋它的命令；`superseded` 結果只保留在舊紀錄。
7. **震盪保護**：worker 記錄每條規則最近 1 分鐘的執行時間戳；超過 10 次即 `Enabled=false`、寫入 `PausedReason`，並透過警報模組發出系統警報。
9. **操作紀錄合併查詢**（2026-12-14 決定）：保留 HTTP 稽核（`scada_audit_events`，含排程變更、連動開關）與控制稽核（`scada_equipment_control_audit`，含手動、排程、連動控制與未執行原因）兩張表；`GET /api/operation-log` 在後端將兩者轉為同一組欄位（時間、來源、操作人或名稱、對象、動作、結果、原因、原定時間），合併排序並以時間游標分頁，依設備查看權過濾。前端不需自行合併。替代方案：另建單一操作紀錄表，資料重複保存；前端分別查詢再合併，分頁與排序無法正確，皆不採用。
   - 規則本身的紀錄（只寫紀錄的動作、輸入不可用、對象無效、震盪暫停）寫入控制稽核，對象種類 `rule`、`PointId` 為規則識別碼，文字存於 `Detail`；不另建資料表。回應使用代碼（`source`、`result`、`action`、`reason`），顯示文字由前端決定。
8. **前端節點畫布自行實作**：SVG 連線＋絕對定位節點，沿用點位總表的拖曳與格線經驗，不引入外部圖形庫（避免依賴與授權審查）；若後續效能不足再評估 React Flow。
10. **規則 API 為資源式**（2026-12-24 決定，比照排程 API）：`/api/control/interlocks` 下以 `PUT /{id}/draft` 存草稿、`POST /{id}/revisions` 發布、`PATCH /{id}`（`{enabled}`）啟用或停用；試算未儲存的輸入為預覽資源 `POST /{id}/evaluation-previews`，回 200 與結果，不儲存、不送控制。連動總開關為單一資源 `GET`、`PATCH /api/control/interlock-switch`（`{paused}`）；草稿與執行版本分開計版（`Revision` 供併行檢查，`RunVersion` 供背景工作），只改草稿不重置執行中的規則。

## Risks / Trade-offs

- 最後一次為準可能讓手動操作很快被連動覆蓋 → 控制紀錄與設備卡片顯示「最後由連動〈規則〉變更」，讓操作員知道原因。
- 節點畫布自製工作量大 → 範例先做基本拖曳、連線、刪除與自動排列，縮放與平移其次。
- 前後端各有一份評估器 → 以共用測試向量鎖定語意。
