# Tasks

## 1. 通訊規則

- [ ] 1.1 在 `web/src/features/communication/communication.ts` 以 TDD 實作連線型別、`validateConnection`（名稱空白、TCP 主機與 1–65535 埠、主機埠重複、RTU `COM{n}`、序列埠重複、鮑率正整數、同位元與停止位元、編輯時不可變更類型）、`aggregateStatus`（正常、部分中斷、中斷、無資料）與 `formatSerial`。以 `npm --prefix web run test` 驗證。

## 2. 通訊連線頁

- [ ] 2.1 新增 `communication-store.ts` 預覽資料（含示範閘道、匯流排與 BACnet 設備）及 `CommunicationStep.tsx`、`ConnectionForm.tsx` 與樣式：三區清單、可展開掛載設備、新增與編輯表單、刪除（有設備時拒絕並顯示設備數）、空白引導、狀態以文字與圖示呈現。在瀏覽器驗證新增 TCP、重複 COM 埠被擋、編輯不可改類型、刪除有設備的連線被拒、刪除空連線成功。
- [ ] 2.2 將 ② 接入 `EngineeringSetup`，`setup-steps.ts` 的 ② 改為「可設定」並更新說明項目，同步調整 `setup-steps.test.ts`。以 lint、typecheck、test、format 驗證，並在 1280 與 390 寬度檢查版面與鍵盤操作。

## 3. 伺服器端保存（後續）

- [ ] 3.1 EF Core 遷移：`scada_modbus_connections` 新增 `name` 並回填，新增 TCP 主機埠唯一索引。以 `dotnet build SCADA.slnx` 與 `dotnet format SCADA.slnx --verify-no-changes --no-restore` 驗證，並確認既有連線回填名稱。
- [ ] 3.2 實作 `GET`／`POST`／`PUT`／`DELETE /api/acquisition/connections` 與狀態彙總、稽核。新增 `web/tests/api/acquisition-connections.mjs`，以 `npm --prefix web run test:bdd` 驗證：清單含掛載設備與狀態、各項驗證 400、重複 409、有設備刪除 409、變更類型 400、操作員 403 且資料不變、稽核含成功與拒絕。
- [ ] 3.3 前端改用 API 取代 `communication-store.ts`，並在瀏覽器驗證新增、編輯、刪除與錯誤提示。
