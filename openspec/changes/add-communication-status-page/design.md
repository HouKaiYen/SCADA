# Design

## 資源與 API

啟用狀態是狀態資源的一部分，沿用既有 PATCH 修改部分欄位的慣例，不使用動詞路徑：

| 方法與路徑 | 權限 | 說明 |
| --- | --- | --- |
| `GET /api/communication-status` | 任何已登入者 | 全部 Modbus 連線與其模組的狀態 |
| `PATCH /api/communication-status/connections/{id}` | 控制權限（工程人員、管理員、操作員） | 內容 `{"enabled": bool}`，回 200 與更新後的連線 |
| `PATCH /api/communication-status/modules/{id}` | 同上 | 同上，對象為模組（模組識別碼即設備識別碼） |

不放在 `/api/acquisition/connections/{id}`：該類別整體要求工程人員（Import 政策），ASP.NET 的授權屬性是疊加而非覆寫，拆成兩個控制器只為了放寬一個 PATCH 並不划算。狀態資源本身同時承載讀取與啟用開關，授權也單純。

回應形狀：

```json
{
  "connections": [{
    "id": "…", "transport": "tcp", "host": "192.168.10.20", "port": 502, "serialPort": null,
    "enabled": true, "state": "abnormal",
    "reason": { "kind": "timeout" }, "since": "2026-12-24T01:00:00Z", "lastSuccessAt": "…",
    "abnormalModules": 1,
    "modules": [{
      "id": "…", "name": "電表", "unitId": 10, "enabled": true, "state": "abnormal",
      "reason": { "kind": "modbusException", "exceptionCode": 2 },
      "since": "…", "lastSuccessAt": "…"
    }]
  }]
}
```

- `state`：`normal`、`abnormal`、`disabled`、`unknown`。模組停用或所屬連線停用時為 `disabled`；沒有已啟用點位或伺服器尚未取樣為 `unknown`。
- `reason.kind`：`connectionFailed`、`timeout`、`modbusException`（帶 `exceptionCode`）、`partialFailure`（帶 `failedCount`、`totalCount`）；非異常為 `null`。
- 連線層：任一模組異常即為 `abnormal`；所有異常模組原因相同且為 `connectionFailed` 或 `timeout` 時，連線的 `reason` 沿用該原因，否則為 `null`，以 `abnormalModules` 表達個數。

## 失敗分類

`ModbusDriver` 將例外轉為可分類的 `ModbusCommunicationException`：

- 無法建立連線（SocketException、連線逾時、序列埠無法開啟）：`connectionFailed`
- 已連線但在逾時與重試後沒有回應：`timeout`
- 設備回應 Modbus 例外（`SlaveException`）：`modbusException`，帶例外碼，說明對照 01 不支援的功能碼、02 位址不存在、03 資料值不合法、04 設備故障，其餘顯示「例外碼 NN」
- 模組內同一輪有成功也有失敗的點位：`partialFailure`，失敗數／已啟用點位數；全部失敗則取失敗原因（連線失敗優先於逾時，逾時優先於例外）

## 狀態追蹤

新增記憶體內的 `CommunicationHealth`（單例）。取樣迴圈每輪對每個模組回報各點位讀取結果，追蹤器計算模組狀態、狀態開始時間（`since`，狀態改變才更新）與最近成功時間。選擇記憶體而非資料庫：這些值每秒變動，保存價值低；代價是伺服器重新啟動後最近成功時間要重新累積，已列為範圍外。

## 停用

- `ModbusConnection.Enabled`、`ModbusDevice.Enabled` 預設 true。
- 取樣查詢排除停用連線與停用模組；這些點位每輪寫入一筆 `value = null`、`quality = "disabled"` 的取樣（與前筆相同則不重複寫入，沿用既有去重）。恢復後下一輪恢復讀取。
- 警報、連動、計算點位只信任品質 `good`，停用品質自然被排除，不會誤報。
- 停用連線時其下模組在畫面顯示已停用且不能單獨恢復；資料庫各自保存自己的旗標，恢復連線後模組回到各自的旗標。
- 稽核操作：`acquisition.connection.disable`／`.enable`、`acquisition.module.disable`／`.enable`，由動作內依內容設定。目標沿用 `modbus-connection`、`modbus-module`。
- 重複送出相同值冪等，回 200。

## 前端

- `GET /api/communication-status` 以 TanStack Query 每 5 秒重新讀取。
- 操作按鈕依 `session.canEngineer || session.canControl` 顯示；檢視者無按鈕。
- BACnet 設備的狀態與停用由 `add-bacnet-objects` 決策 7 提供；排序規則與摘要數量沿用範例。

## 待決與取捨

- 停用期間的控制寫入不在本案處理（範圍外），後續與控制模組一起決定。
