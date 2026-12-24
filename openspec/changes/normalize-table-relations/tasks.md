每組各一個遷移與獨立提交，遷移名稱如括號；每表每欄加中文註解。遷移以含舊資料的資料庫驗證升級後內容。

## 1. 警報（`AlarmHistorySnapshots`）

- [x] 1.1 事件新增規則名稱與類別並回填，`rule_id` 可空、規則刪除時清空；查詢與權限過濾改讀事件欄位。BDD：移除有歷史的點位警報後歷史不變、權限不變，且規則已刪除。
- [x] 1.2 刪除規則前復歸發生中的事件，移除「保留失效規則」的處理；來源隨規則刪除。BDD：發生中移除後記錄復歸且可確認。
- [x] 1.3 連動警報規則外鍵連到連動規則並連帶刪除，刪除前復歸。BDD：刪除發生中的連動規則。
- [x] 1.4 索引 `scada_points(device_id)`、`scada_alarm_sources(point_id)`、`scada_alarm_events(rule_id)`。

## 2. 排程（`ScheduleRunRelations`）

- [x] 2.1 執行紀錄拆欄並外鍵到排程，由既有文字鍵轉換；重新啟動不重複、刪除排程後操作紀錄保留、執行途中刪除不送控制。更新 `equipment-control.mjs`、`equipment-schedule.mjs`，補 BDD。
- [x] 2.2 移除設定檔排程，仍有設定時於啟動記錄警告；既有測試改由排程 API 建立。

## 3. 可靠度（`ReliabilityByEquipment`）

- [ ] 3.1 設定改以設備為主鍵、點位可空，刪除 `ReliabilityBindingMaintenance`；補 BDD：同時移除兩個點位、只移除一個、改接模組後刪除原模組、刪除設備。
- [ ] 3.2 移除 `/api/reliability/devices`，既有測試改用設備路徑，更新 OpenAPI 與前端型別。

## 4. 圖控（`GraphicPageRelations`）

- [ ] 4.1 移除舊圖控：`/api/graphics`、備份、`SubscribePage`、相關引用查詢與測試；仍有價值的授權與即時情境改以子系統圖控驗證，不得直接刪除。
- [ ] 4.2 版面主鍵改為子系統與頁面並建立外鍵，標記位置拆成兩張表；讀寫 API 維持同一份版面與修訂版本。BDD：刪除設備與點位、設備換頁、引用不存在的設備、頁面改名、未使用的頁面 404。
- [ ] 4.3 案場設定取消已有版面的頁面時回 409 `layoutsInUse`，帶 `removeLayouts` 才刪除；前端顯示受影響的頁面，註明設備與點位不會刪除並確認。BDD 與 Vitest 驗證取消、確認、仍有設備時拒絕，以及刪除版面後設備、點位與其設定、其他頁面的標記都不變。

## 5. 驗收

- [ ] 5.1 重新列出全部資料表的外鍵與沒有外鍵的識別碼欄位，逐項核對 design 的保留理由。
- [ ] 5.2 在瀏覽器驗證取消頁面的確認、移除點位後的可靠度提示與警報歷史。
- [ ] 5.3 建置、格式、lint、型別、前後端測試、BDD 與 `openspec validate --all --strict` 全部通過。
