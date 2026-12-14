# Tasks

## 1. 通訊規則

- [x] 1.1 在 `web/src/features/communication/communication.ts` 以 TDD 實作連線型別、`validateConnection`（TCP IP 與 1–65535 埠、IP 與埠重複、RTU `COM{n}`、序列埠重複、鮑率正整數、同位元與停止位元、編輯時不可變更類型）、`aggregateStatus`（正常、部分中斷、中斷、無資料）與 `formatSerial`。以 `npm --prefix web run test` 驗證。

## 2. 通訊連線頁

- [x] 2.1 新增 `communication-store.ts` 預覽資料及 `CommunicationStep.tsx`、`ConnectionForm.tsx` 與樣式：三區清單、新增與編輯表單、刪除、空白引導、狀態以文字與圖示呈現。在瀏覽器驗證新增 TCP、重複 COM 埠被擋、編輯不可改類型、刪除空連線成功。
- [x] 2.2 將 ② 接入 `EngineeringSetup`，`setup-steps.ts` 的 ② 改為「可設定」並更新說明項目，同步調整 `setup-steps.test.ts`。以 lint、typecheck、test、format 驗證，並在 1280 與 390 寬度檢查版面與鍵盤操作。
- [x] 2.3 移除連線的盤名欄位，清單、訊息與 ③ 的模組選單改以 `connectionLabel`（`IP:連接埠` 或 COM 埠）辨識連線。以 lint、typecheck、test、format 驗證。
- [x] 2.4 新增共用 `CountdownToast`，刪除連線、模組、位址被拒時改用倒數彈出提示，成功訊息維持行內。在瀏覽器驗證倒數、暫停、手動關閉與再次觸發，並以 lint、typecheck、test、format 驗證。

## 3. 通訊模組與位址畫面

- [ ] 3.1 整理 `web/src/features/io/io.ts` 的參考位址解析與格式化、範圍產生（同區段、500 上限、協定位址加區段換算）、CSV／貼上解析、重複略過，以 `io.test.ts` 驗證規格中各情境並提交。
- [ ] 3.2 整理 `ModulePanel.tsx`、`AddressPanel.tsx` 並接入 `CommunicationStep`：連線展開模組清單（Unit ID 範圍與重複、模組使用中不可刪）、模組位址清單（加入範圍、匯入、備註、使用情形、使用中不可刪）、連線刪除改以模組數判斷。在瀏覽器驗證規格情境，並以 lint、typecheck、test、format 驗證後提交。

## 4. 伺服器端保存

- [ ] 4.1 EF Core 遷移：`scada_modbus_connections` 的 TCP IP 與埠唯一索引、`timeout_ms` 與 `retries`（含範圍檢查，既有連線為預設值）、`scada_points.note`、設備類別 `communication-module`。以 `dotnet build SCADA.slnx` 與 `dotnet format SCADA.slnx --verify-no-changes --no-restore` 驗證，並確認既有資料可套用遷移。
- [ ] 4.2 實作連線、模組、位址 API 與狀態彙總、稽核；新位址預設不啟用。新增 `web/tests/api/acquisition-connections.mjs`，以 `npm --prefix web run test:bdd` 驗證：清單含模組與狀態、各項驗證 400、重複 409、使用中刪除 409、變更類型 400、操作員 403 且資料不變、範圍與匯入的新增數／略過數／錯誤列、稽核含成功與拒絕。
- [ ] 4.3 確認 NModbus 採集只讀取啟用位址並使用模組的 Unit ID：擴充 `web/tests/api/modbus-tcp.mjs`，驗證同一閘道下兩個 Unit ID 的位址各自讀取、未啟用位址不讀取、改 Unit ID 後下一輪以新站號讀取，以及模擬從站延遲回應時依連線的逾時與重試次數判斷成功或通訊中斷。
- [ ] 4.4 前端以 API 取代 `communication-store.ts` 與 `io-store.ts` 的連線、模組、位址資料，介面不變；在瀏覽器驗證新增、編輯、刪除與錯誤提示。
