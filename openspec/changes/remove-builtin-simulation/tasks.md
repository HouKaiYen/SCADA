> 實作前須先取得 proposal.md 開放問題 Q1 至 Q4 的決定。每項任務完成時，勾選、程式、測試同一筆提交。

## 1. BDD 共用 Modbus 從站

- [ ] 1.1 先寫失敗的測試：新增 `web/tests/api/support/modbus-slave.mjs` 的自測（FC1/2/3/4 讀取、FC5/6/15/16 寫入後可讀回、未支援功能碼回例外碼 01、`setOffline`、`close` 釋放埠）。驗證：自測以 `node` 執行失敗，實作後通過。
- [ ] 1.2 實作 `modbus-slave.mjs`（design D1）。驗證：自測通過、`npm run lint`、`npm run format`。
- [ ] 1.3 把 `modbus-tcp.mjs` 與 `equipment-control-points.mjs` 內的臨時從站改用共用模組，斷言不變；核對 `acquisition-connections.mjs`、`modbus-configuration.mjs` 是否也應改用。驗證：完整 BDD `bash "$TEMP/run-bdd.sh"` 全綠且 PASS 數不變。

## 2. BDD 逐模組脫離 `/api/simulator`

每項改完立即跑該套件與完整 BDD；改一個套件一筆提交，勿合併。

- [ ] 2.1 `acquisition.mjs`：設備改 `modbus` 並連到從站，`setHolding` 取代寫值。驗證：完整 BDD。
- [ ] 2.2 `realtime-screens.mjs` 與 `page-subscriptions.mjs`：從站值變化驅動快照與推送。驗證：完整 BDD。
- [ ] 2.3 `alarms.mjs`：警報觸發與復歸由從站值驅動。驗證：完整 BDD。
- [ ] 2.4 `graphics.mjs`：圖控取樣由從站值驅動。驗證：完整 BDD。
- [ ] 2.5 `point-binding.mjs` 與 `point-decoding.mjs`：改綁、解碼取樣由從站值驅動。驗證：完整 BDD。
- [ ] 2.6 `equipment-points.mjs`（四處）：設備點位、計算點位與狀態。驗證：完整 BDD。
- [ ] 2.7 `equipment-interlock.mjs`：互鎖條件由從站值驅動。驗證：完整 BDD。
- [ ] 2.8 `equipment-control.mjs`、`equipment-schedule.mjs`、`reliability.mjs`：只改設備協定為 `modbus`（必要時連到從站）。驗證：完整 BDD。
- [ ] 2.9 xUnit 6 個檔案的 `simulation` 設備改 `modbus`；`EquipmentInterlockPostgresTests` 不再建立 `SimulatedPointDriver`。驗證：`dotnet build`、`dotnet format --verify-no-changes`、`dotnet test`。
- [ ] 2.10 確認 `grep -rn "api/simulator" web/tests` 無結果、`grep -rn "\"simulation\"" tests` 只剩負向測試。驗證：搜尋結果記錄於提交說明。

## 3. 移除後端模擬

- [ ] 3.1 先寫失敗的 BDD：`PUT /api/simulator/{address}` 回 404、匯入 `protocol=simulation` 回 400、缺省協定回 400（新增於 `acquisition.mjs`／`point-binding-import.mjs`）。驗證：實作前失敗。
- [ ] 3.2 刪除 `SimulatedPointDriver.cs`，移除 `IPointReader`、`AcquisitionModule` 註冊、`AcquisitionController` 端點、`AcquisitionService.SetSimulatorReading`、`SamplingWorker` 與 `EquipmentControlService`、`PointBindingService` 的模擬分支、匯入控制器的 `simulation`。驗證：`dotnet build`、`dotnet format --verify-no-changes`、`dotnet test`、完整 BDD。
- [ ] 3.3 依 Q3 新增 EF Core 遷移處理既有 `simulation` 設備，並更新 `DeviceConfiguration` 欄位註解與資料庫註解。驗證：新增遷移測試（舊資料升級後無有效模擬設備）、`dotnet test`、完整 BDD。
- [ ] 3.4 重新產生並提交 `web/openapi/scada.json`、`web/src/shared/api/schema.d.ts`，刪除 `docs/development/api-contracts.md` 的 simulator 列；把 xUnit `SimulatedRtu` 改名 `TestModbusRtuSlave`。驗證：`dotnet test`、`npm run typecheck`、契約產生流程無差異。

## 4. 移除前端示範值

依 Q1、Q2、Q4 的決定調整範圍。每項先寫失敗的測試（例如沒有讀值時顯示「無讀值」與原因），再實作。

- [ ] 4.1 新增「無讀值」顯示規則與元件（design D5），涵蓋三種原因與設定值欄位不預填；對應 `real-readings-only` 的所有情境。驗證：`npm run test`、`lint`、`typecheck`、`format`。
- [ ] 4.2 移除 ② 假讀值：`demo-address-readings.ts`、`address-usage.ts`、`equipment-store.ts` 的假讀值與假失敗；② 沒有真實讀值時顯示「無讀值」。驗證：web 全套檢查。
- [ ] 4.3 移除 ③ 預覽的模擬值：`simulation.ts`、`SimCell.tsx`、`EquipmentPreview`、`index.ts` 匯出；依 Q1 同步更新 `add-equipment-point-mapping`、`add-point-signal-inversion` 規格。驗證：web 全套檢查、`openspec validate --all --strict`。
- [ ] 4.4 移除 `use-equipment-device.tsx` 設定值預設 24；平面圖卡片模擬回授（`shared/floor-plan/hooks.ts`）。驗證：web 全套檢查。
- [ ] 4.5 移除監控總覽示範警報：`auto-jump.ts` 的 `demoAlarms`、`alarm-store.ts` 的示範群組；顯示「目前沒有警報」。驗證：web 全套檢查。
- [ ] 4.6 核對 `demoReadings` 使用處，更名為 `liveReadings`；若含預設值或假值，改為無讀值。驗證：web 全套檢查。
- [ ] 4.7 依 Q4 決定處理其餘示範來源（design 盤點二「待後端」各項）：本變更只標示「示範資料」，或立即移除並顯示空狀態；各項實際移除連結到其後端任務。驗證：web 全套檢查。
- [ ] 4.8 依 Q2 處理圖例頁示範標示。驗證：web 全套檢查。
- [ ] 4.9 更新 `build-scada-v1` tasks 的「協定模擬器」「使用模擬器」為「模擬從站」。驗證：`openspec validate --all --strict`。

## 5. 最終檢查

- [ ] 5.1 後端：`dotnet build`、`dotnet format --verify-no-changes`、`dotnet test` 全數通過。
- [ ] 5.2 前端：`npm run lint`、`typecheck`、`test`、`format`、`build` 全數通過。
- [ ] 5.3 完整 BDD：`bash "$TEMP/run-bdd.sh"` 全綠，PASS 數不少於移除前。
- [ ] 5.4 全文搜尋 `simulator`、`SimulatedPoint`、`simulation` 協定值、`demoAddressReadings`、`SimCell`，只剩已核准的例外。
- [ ] 5.5 瀏覽器實測：用外部 Modbus 從站（獨立程序，不使用產品內建的任何來源）連線，驗證 ② 位址讀值、③ 預覽、設備卡片、監控總覽警報，以及離線與未綁位址時的「無讀值」原因文字。
- [ ] 5.6 `openspec validate --all --strict` 通過，並以 `superpowers:requesting-code-review` 對照 `real-readings-only` 與 `test-fixtures` 每條需求是否都有測試。
