# Tasks

## 1. 前端範例

- [x] 1.1 設定檔模型、檢查與迴路展開（`device-template.ts`）、JSON 檔格式（`device-template-file.ts`）、設定檔編輯器（`features/device-templates/`）與 ② 匯入（`DeviceImportDialog`），資料存於瀏覽器，以 `device-template.test.ts`、`device-template-file.test.ts` 驗證；已提交（e707eff）並由使用者試用（2026-12-14）。

## 2. 批次讀取

- [x] 2.1 EF Core 遷移：`scada_modbus_devices` 新增 `register_block`、`coil_block`（含範圍檢查，可空值）。以 `dotnet build SCADA.slnx` 與 `dotnet format SCADA.slnx --verify-no-changes --no-restore` 驗證。
- [x] 2.2 `SamplingWorker` 依連線、模組、區段合併相鄰啟用位址，`ModbusDriver` 以多值讀取並依連線重用 master、IO 例外時重建。以單元測試驗證分批規則（相鄰、空洞、區塊上限、預設值）；擴充 `web/tests/api/modbus-tcp.mjs`，以 NModbus 模擬從站驗證規格「批次讀取」與「連線重用」情境及讀值與逐點讀取相同。
- [x] 2.3 ② 模組設定可填一次讀取的暫存器數（1–125）與線圈數（1–2000），留空為預設；設備不支援一次讀多個時可調小，1 為逐一讀取。擴充 `web/tests/api/acquisition-connections.mjs` 驗證儲存、清空與超出範圍 400。

## 3. 匯入 API

- [x] 3.1 `POST /api/acquisition/device-imports`（建立預覽）與 `PATCH /api/acquisition/device-imports/{id}`（`{status: "applied"}` 套用）：套用時單一交易建立連線、模組（帶區塊大小）、位址、設備與點位並發布，沿用既有驗證，失敗整批回滾並回傳全部問題；稽核。新增 `web/tests/api/device-import.mjs` 驗證規格「匯入設備」情境、操作員 403、匯入失敗時資料不變。BACnet 匯入待 `add-bacnet-objects` 4.1；點位額度檢查延後。

## 4. 串接與驗收

- [ ] 4.1 ② 匯入改接 API，介面不變；在瀏覽器以模擬從站匯入三迴路電表並在能源管理看到三張卡片的讀值。（程式已完成：匯入對話框改接 API、BACnet 顯示尚未支援；尚缺瀏覽器驗收。）
- [ ] 4.2 執行 web 的 lint、typecheck、test、format、build、test:bdd 與 `dotnet build SCADA.slnx`、`dotnet test`、`openspec validate --all --strict`，全數通過。

## Workflow follow-up

- 依賴 `add-communication-connections`（連線、模組、位址 API 與逾時重試）與 `add-equipment-point-mapping`（設備與點位發布）的後端。
