# Tasks

## 1. 前端雛形整理

- [ ] 1.1 整理並提交 `web/src/features/io/` 的規則模組與測試：`io.ts`（解碼、衝突、使用中、後續字組、來源、反向、移除點位清除引用、工程值換算）、`simulation.ts`（模擬值與實際讀值、警報判斷、顯示文字）；以 `npm --prefix web run test` 驗證。
- [ ] 1.2 提交共用元件變更：`DeviceCard` 數值列（`display: 'value'`）、`SetpointInput` 與 `setpoint.ts`（含測試）；確認監控既有頁面外觀不變。以 lint、typecheck、test、format 與瀏覽器檢查驗證。
- [ ] 1.3 提交 ③ 畫面：`AssignmentStep`、`EquipmentStep`、`AddressPicker`、`PointEditor`、`ScaleFields`、`IconPicker`、`EquipmentPreview`、`SimCell`、`AddressCheck`，並更新 `setup-steps.ts`。在瀏覽器以 1280 與 390 寬度驗證規格中 ③ 的情境，鍵盤可操作浮動視窗與設定值送出。

## 2. 資料與解碼

- [ ] 2.1 EF Core 遷移：`scada_equipment`、`scada_equipment_points`、`scada_point_controls`、警報來源 `condition`／`threshold`、解碼 `Direct` 模式與 `Invert`。以 `dotnet build`、`dotnet format --verify-no-changes` 與 `pwsh -File tests/Test-CodeOrganization.ps1` 驗證。
- [ ] 2.2 `PointDecoder` 支援 `Direct` 與 `Invert`，以單元測試驗證反向、暫存器位元反向與不可判定情境。
- [ ] 2.3 既有資料遷移（Device 轉模組並建立 Equipment、既有點位 ID 保留為設備點位、圖控標記與授權對應、appsettings 控制設定匯入），遷移前自動備份。以 BDD 驗證遷移後圖控、警報、排程、連動引用的點位 ID 與歷史不變。

## 3. 設備與點位 API

- [ ] 3.1 實作 Equipment CRUD 與點位讀取、預覽、發布（修訂號、差異、驗證、異動紀錄、位址啟用與額度整批檢查）。新增 `web/tests/api/equipment-points.mjs`，以 `npm --prefix web run test:bdd` 驗證：新增設備、分配位址、跨模組點位、暫存器拆位元、缺暫存器 400、衝突 400、超額 409 且不部分啟用、修訂號衝突 409、操作員 403、移除點位後位址回到不啟用、更換位址保留 ID 與歷史。

## 4. 控制

- [ ] 4.1 `EquipmentControlService` 改讀資料庫控制設定，實際值取代 `FeedbackPointId`，動作對應由狀態文字產生；手動控制授權資源改為 Equipment。以既有控制 BDD 回歸驗證衝突、稽核與授權。
- [ ] 4.2 控制寫入編碼與 NModbus 多暫存器寫入：反向、倍率與小數位逆算、float32／uint32 字序、`WriteMultipleRegisters`。擴充 `web/tests/api/modbus-tcp.mjs` 以模擬從站驗證：反向 Coil 寫入 0、uint16 ×0.1 寫入 225、float32 低字組在前寫入兩個暫存器後讀回 18.5。

## 5. 警報

- [ ] 5.1 `AlarmSource` 條件與門檻、`AlarmMonitor` 判斷，點位警報發布時建立或更新規則（等級對應優先級 1／3／5）。擴充 `web/tests/api/alarms.mjs` 驗證高於、低於、代碼等於、反向數位、資料不完整與恢復。

## 6. 圖控與前端串接

- [ ] 6.1 圖控標記改綁 Equipment，讀取 API 回傳設備點位顯示與控制設定；擴充 `web/tests/api/graphics.mjs` 驗證既有單點位標記不變、設備標記讀到設定。
- [ ] 6.2 前端 ③ 以 API 取代 `io-store.ts`（設備、點位、發布、預覽差異、實際讀值），介面不變；在瀏覽器驗證新增、發布、衝突與錯誤提示。

## 7. 匯入與備份

- [ ] 7.1 設備點位匯入（Excel／CSV 預覽與發布），以 BDD 驗證新案場點表與錯誤列。
- [ ] 7.2 專案備份涵蓋模組、位址、設備、點位、控制與警報設定，以既有備份 BDD 驗證還原後點位 ID 與圖控相同。

## 8. 整合驗收

- [ ] 8.1 以 NModbus 模擬從站走一次：② 建立閘道、兩個模組與位址 → ③ 建立 AHU-01 分配跨模組點位、反向故障、可控制啟停與溫度設定、低水位警報 → 監控卡片讀值、控制送出、實際值一致與不符、警報產生與恢復。執行 web 的 lint、typecheck、test、format、build、test:bdd 與 `dotnet build SCADA.slnx` 全數通過。

## Workflow follow-up

- `add-equipment-point-roles` 已由本變更取代，待本變更完成後一併處理（不封存其角色規格）。
