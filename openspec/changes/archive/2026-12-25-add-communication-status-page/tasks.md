## 1. 後端：停用旗標與 API

- [x] 1.1 先寫失敗測試（BDD）：停用／恢復連線與模組、重複操作冪等、檢視者被拒絕、不存在回 404、稽核操作名稱
- [x] 1.2 `ModbusConnection`、`ModbusDevice` 新增 `Enabled`（預設 true，欄位與資料表中文註解）與 EF 遷移
- [x] 1.3 新增 `CommunicationStatusController`／服務：`PATCH /api/communication-status/connections/{id}`、`/modules/{id}`（控制權限），動作內設定稽核操作 `acquisition.{connection|module}.{disable|enable}`，`AuditTargetNames` 補目標
- [x] 1.4 前端 `operation-log` 新增四個中文操作名稱與測試
- [x] 1.5 重新產生 OpenAPI 與前端型別

## 2. 後端：取樣略過停用範圍

- [x] 2.1 先寫失敗測試：停用模組與停用連線不讀取、點位品質寫入 `disabled`、恢復後重新讀取、警報不因停用觸發
- [x] 2.2 `SamplingWorker` 對停用範圍不讀取並寫入 `disabled` 取樣（資料庫品質檢查與註解、遷移同步新增 `disabled`），確認 `PointDecoder`、警報、連動只信任 `good`

## 3. 後端：失敗原因追蹤

- [x] 3.1 先寫失敗測試：`ModbusDriver` 失敗分類（連線拒絕、連線逾時、無回應、例外碼）、模組狀態彙總（全部失敗、部分失敗 N/M、恢復）
- [x] 3.2 `ModbusDriver` 拋出可分類的 `ModbusCommunicationException`
- [x] 3.3 新增 `CommunicationHealth` 追蹤模組與連線狀態、異常開始時間、最近成功時間；`SamplingWorker` 每輪回報

## 4. 後端：通訊狀態讀取 API

- [x] 4.1 先寫失敗的 BDD：以行程內 Modbus TCP 從站產生連線失敗、逾時、例外碼 02、部分點位異常，驗證 `GET /api/communication-status`；操作員可讀、未登入 401
- [x] 4.2 `GET /api/communication-status` 合併設定、啟用旗標與健康追蹤
- [x] 4.3 重新產生 OpenAPI 與前端型別

## 5. 前端

- [x] 5.1 先寫失敗測試：以 API 資料顯示狀態、原因文字（四種含例外碼說明）、異常開始與最近成功時間、摘要與排序、操作員可操作／檢視者唯讀、一次點擊即送出 PATCH 無確認
- [x] 5.2 以伺服器資料取代範例的瀏覽器停用紀錄；BACnet 顯示狀態未知且無停用；每 5 秒重新讀取
- [x] 5.3 路由、監控總覽連結列與導覽沿用範例；lint、型別、測試、格式、建置通過

## 6. 驗證

- [x] 6.1 全部 BDD、後端與前端測試、`openspec validate --all --strict` 通過
