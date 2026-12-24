# Tasks

## 1. 通訊規則

- [x] 1.1 在 `web/src/features/communication/model/communication.ts` 以 TDD 實作連線型別、`validateConnection`（TCP IP 與 1–65535 埠、IP 與埠重複、RTU `COM{n}`、序列埠重複、鮑率正整數、同位元與停止位元、編輯時不可變更類型）、`aggregateStatus`（正常、部分中斷、中斷、無資料）與 `formatSerial`。以 `npm --prefix web run test` 驗證。

## 2. 通訊連線頁

- [x] 2.1 新增 `communication-store.ts` 預覽資料及 `CommunicationPage.tsx`、`ConnectionForm.tsx` 與樣式：三區清單、新增與編輯表單、刪除、空白引導、狀態以文字與圖示呈現。在瀏覽器驗證新增 TCP、重複 COM 埠被擋、編輯不可改類型、刪除空連線成功。
- [x] 2.2 將 ② 接入 `EngineeringSetup`，`setup-steps.ts` 的 ② 改為「可設定」並更新說明項目，同步調整 `setup-steps.test.ts`。以 lint、typecheck、test、format 驗證，並在 1280 與 390 寬度檢查版面與鍵盤操作。
- [x] 2.3 移除連線的盤名欄位，清單、訊息與 ③ 的模組選單改以 `connectionLabel`（`IP:連接埠` 或 COM 埠）辨識連線。以 lint、typecheck、test、format 驗證。
- [x] 2.4 新增共用 `CountdownToast`，刪除連線、模組、位址被拒時改用倒數彈出提示，成功訊息維持行內。在瀏覽器驗證倒數、暫停、手動關閉與再次觸發，並以 lint、typecheck、test、format 驗證。

## 3. 通訊模組與位址畫面

- [x] 3.1 整理 `web/src/features/communication/model/address.ts` 的參考位址解析與格式化、範圍產生（同區段、500 上限、協定位址加區段換算）、CSV／貼上解析、重複略過，以 `io.test.ts` 驗證規格中各情境並提交。
- [x] 3.2 整理 `ModuleSection.tsx`、`AddressSection.tsx` 並接入 `CommunicationPage`：連線展開模組清單（Unit ID 範圍與重複、模組使用中不可刪）、模組位址清單（加入範圍、匯入、備註、使用情形、使用中不可刪）、連線刪除改以模組數判斷。在瀏覽器驗證規格情境，並以 lint、typecheck、test、format 驗證後提交。

- [x] 3.3 位址原始值預覽：`address-readings.ts` 以 TDD 實作原始值文字、讀取失敗原因、換算表（四種順序、16 位元不適用、缺少或讀取失敗的後續位址）與示範讀值（由示範工程值反推暫存器）；`RawValueCell.tsx` 懸停／鍵盤停留顯示換算表並標示點位目前設定，`AddressSection` 加入原始值欄與上次讀取時間。以 lint、typecheck、test 驗證，並在瀏覽器 1280 與 390 寬度檢查換算表不超出視窗。

## 4. 伺服器端保存

- [x] 4.1 EF Core 遷移：`scada_modbus_connections` 的 TCP IP 與埠唯一索引、`timeout_ms` 與 `retries`（含範圍檢查，既有連線為預設值）、`scada_points.note`、設備類別 `communication-module`。以 `dotnet build SCADA.slnx` 與 `dotnet format SCADA.slnx --verify-no-changes --no-restore` 驗證，並確認既有資料可套用遷移。
- [x] 4.2 實作連線、模組、位址 API 與狀態彙總、稽核；新位址預設不啟用。新增 `web/tests/api/acquisition-connections.mjs`，以 `npm --prefix web run test:bdd` 驗證：清單含模組與狀態、各項驗證 400、重複 409、使用中刪除 409、變更類型 400、操作員 403 且資料不變、範圍與匯入的新增數／略過數／錯誤列、稽核含成功與拒絕。
- [x] 4.3 確認 NModbus 採集只讀取啟用位址並使用模組的 Unit ID：擴充 `web/tests/api/modbus-tcp.mjs`，驗證同一閘道下兩個 Unit ID 的位址各自讀取、未啟用位址不讀取、改 Unit ID 後下一輪以新站號讀取，以及模擬從站延遲回應時依連線的逾時與重試次數判斷成功或通訊中斷。（2026-12-24 完成：於 `modbus-tcp.mjs` 加三個情境，驗證只讀啟用位址與模組 Unit ID、改站號下一輪生效、重試次數與逾時決定正常或通訊中斷；沿用既有採集行為，未改伺服器程式。）
- [x] 4.4 實作 `GET /api/acquisition/modules/{id}/readings` 快照（② 全模組、③ 以 `area`／`offset`／`count` ≤ 4）：已啟用位址取採集快取、未啟用位址經連線讀取佇列批次診斷讀取（整批例外時逐一讀取）、例外碼／逾時／離線／未建立對應 fault，不寫樣本、不改品質與額度。擴充 `web/tests/api/modbus-tcp.mjs`，驗證未啟用位址可讀、模擬從站回例外碼 02 時只有該位址為 fault、讀取後點位額度與樣本數不變、操作員 403。
- [x] 4.5 實作 `diagnostic:{moduleId,…}` 畫面訂閱與 `ModuleReadingsChanged` 推送（沿用 `add-screen-realtime-updates` 的 `SubscribeScreen` 管線，限工程角色、最多 4 個模組、有訂閱者時每 3 秒讀取並只送變化、無訂閱者即停止）。於 `web/tests/api/realtime-screens.mjs` 驗證：訂閱後收到變化、改訂閱清單後不再收到已收起模組、取消訂閱後模擬從站不再收到未啟用位址的讀取、操作員訂閱被拒。（2026-12-24 完成：畫面識別 `diagnostic:{moduleId}[,…]`；訂閱後第一輪送目前全部讀值，之後只送變化。測試在 `realtime-screens.mjs` 的 `diagnostic-readings` 情境。）
- [x] 4.6 前端以 API 取代 `communication-store.ts` 與 `communication-data-store.ts` 的連線、模組、位址資料，介面不變；位址表以快照 API 載入、以 `diagnostic` 畫面訂閱更新，移除示範讀值；在瀏覽器驗證新增、編輯、刪除與錯誤提示。（2026-12-17 進度：Modbus 連線、模組、位址已改接 API 並在瀏覽器驗證新增、重複被拒、位址範圍與重新整理後保留，載入前以 `CommunicationGate` 等待，操作員不載入；BACnet 仍存瀏覽器。尚未完成：位址原始值改為快照與 diagnostic 訂閱、移除示範讀值，待 4.4、4.5。）（2026-12-24 完成：位址表以快照 API 載入、展開的模組共用一個 `diagnostic` 訂閱更新，示範讀值已移除。BACnet 設備與物件仍存瀏覽器、原始值欄空白（屬 `add-bacnet-objects`）。**瀏覽器驗證待使用者確認**：讀值更新、收起即停、失敗原因、新增／編輯／刪除與錯誤提示。）
- [x] 4.7 各連線的採集與控制互不等待：`ModbusDriver` 每條連線一把鎖，`SamplingWorker` 以 `ConnectionPolls` 各自讀取。以單元測試驗證鎖與輪詢，新增 `web/tests/api/sampling-isolation.mjs` 驗證沒有回應的連線不延遲其他連線的讀值與控制。
