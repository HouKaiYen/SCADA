# Tasks

## 1. 前端預覽

- [x] 1.1 時間表規則模組（`web/src/features/schedules/schedule.ts`）：v2 定義、v1 相容轉換、下一個時間點、7 天預覽、假日例外、重複時間檢查、同種類對象檢查。以 Vitest 驗證（週一至週五 08:00／18:00、跨週、假日、單次已過、v1 轉換）。（`schedule.ts`：`occurrences`、`preview`、`nextRun`、`validate`、`fromLegacy`、`onlyTimesChanged`）
- [x] 1.2 ⑥ 與監控排程頁：排程清單（篩選、下次執行、草稿標示、對象無效標示）與排程編輯（對象挑選器可混合數位、代碼、按鈕、數值與警報開關，星期與時間列每列各對象分別選動作，動作以寫入值保存、假日、7 天預覽、發布／啟停／刪除、只有查看權時唯讀），以 localStorage 模擬。在瀏覽器以 1280 與 390 寬度驗證規格情境，並確認 ⑥ 版面不因操作跳動。 已完成清單（啟用開關、下次執行與動作、草稿標示）與編輯（對象可混合數位、代碼、數值與警報開關，時間列每列各對象分別選寫入值，單次日期、假日例外、7 天預覽、發布／刪除），在瀏覽器以 1280 寬度驗證。篩選與窄螢幕見 1.6。
- [x] 1.3 `ControlSummary` 元件與示範紀錄：③ 點位設定（可控制點位、提供警報開關的點位，含「預覽中的操作不會記錄」）、監控設備卡片（含警報開關）；展開最近 20 筆。以 Vitest 驗證摘要文字（手動、排程、被後續指令覆蓋、無排程），瀏覽器驗證三處顯示。 已完成 `ControlSummary`（`features/control-history`）：監控設備卡片與 ③ 圖控預覽卡片的每個控制項下方一行摘要（最後變更、下次排程），展開為最近 20 筆與被誰覆蓋、手動 60 秒內被自動控制改掉的提示；沒有紀錄也沒有排程時不顯示；③ 註明預覽中的操作不會記錄。以 Vitest 驗證摘要、20 筆上限與下次排程；在瀏覽器驗證監控卡片。③「點位設定」表單內的摘要見 1.7。
- [ ] 1.7 ③ 點位設定表單（可控制點位、提供警報開關的點位）內顯示同一個控制摘要。
- [ ] 1.4 ③ 取消可控制或「提供警報開關」時，確認訊息列出引用的排程，排程標示對象無效。以 Vitest 與瀏覽器驗證。
- [x] 1.5 監控區排程頁：有「排程時間調整」權的操作人員可改星期、時間、單次日期與假日例外並發布、啟停；控制對象與動作唯讀。 開關與時間修改寫入操作紀錄（含修改前後的時間表）；在瀏覽器以操作員把公共區照明 18:00 改為 17:30 並發布，確認對象與動作唯讀、操作紀錄記下修改。
- [ ] 1.6 排程清單依控制對象所屬子系統與頁面篩選、對象無效的清單標示，並在 390 寬度驗證排程清單與編輯。

## 2. 排程定義與執行

- [ ] 2.1 `ScheduleManagement.Definition` v2 與 v1 相容讀取、驗證（同時間重複、對象同種類、時區）。以單元測試驗證轉換與驗證錯誤；`dotnet build`、`dotnet format --verify-no-changes`。
- [ ] 2.2 `EquipmentSchedule` 依星期與多個時間動作產生時間點，假日例外寫入 `skipped` 稽核；`EquipmentScheduleScenarios` 新增週一至週五兩個時間點、假日、錯過不補執行與 v1 排程照常執行的情境。
- [ ] 2.3 `ResolveAsync` 改讀資料庫控制設定並支援設備點位（計算點）與警報開關目標；對象無效時略過並寫入稽核。以 BDD 驗證排程控制設備點位與警報開關、對象失效不影響其他對象。

## 3. 稽核與查詢 API

- [ ] 3.1 EF Core 遷移：稽核新增 `TargetKind`、`SourceName`、`ScheduleId`、`Reason` 與索引；手動、排程、連動寫入新欄位，被覆蓋時記錄覆蓋者。以 `pwsh -File tests/Test-CodeOrganization.ps1` 與既有控制 BDD 回歸驗證。
- [ ] 3.2 新增 `GET /api/control/schedules`、`/schedules/{id}/preview`、`/targets/{pointId}/summary`、`/targets/{pointId}/history`。新增 `web/tests/api/control-history.mjs`，以 `npm --prefix web run test:bdd` 驗證：清單與下次執行、草稿預覽 7 天、摘要（手動、排程、無排程）、紀錄排序與 20 筆上限、被覆蓋紀錄、無查看權 403。

## 4. 前端串接

- [ ] 4.1 排程頁與 `ControlSummary` 改接 API，介面不變；在瀏覽器驗證建立「週一至週五 08:00 警報關閉、18:00 警報開啟」、發布後清單與 ③ 顯示下次排程，模擬時間到達後紀錄出現排程來源。

## 5. 整合驗收

- [ ] 5.1 執行 web 的 lint、typecheck、test、format、build、test:bdd 與 `dotnet build SCADA.slnx`、`dotnet test`，全數通過。

## Workflow follow-up

- 本變更依賴 `add-equipment-point-mapping` 的控制設定入庫與點位警報開關（任務 4.1、5a.1）；後端任務 2.3 之後的工作需在其完成後進行。
