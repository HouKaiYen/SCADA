# SCADA 後端介面

以下為目前可呼叫的 HTTP 介面。路徑相對於同來源 SCADA HTTPS 入口。JSON 採 camelCase，識別碼使用 UUID，時間使用帶時區的 ISO 8601 字串。受保護 API 使用登入回傳的 `__Host-scada-session` Cookie。未登入回傳 401，權限不足回傳 403。格式或範圍不符通常回傳 400，找不到指定資源回傳 404，版本或執行衝突回傳 409。使用者端須能處理空白的錯誤回應。

## 登入與管理

| 方法與路徑 | 請求或回應 |
|---|---|
| `GET /api/health` | 200 與 `{"database":"ready"}`，資料庫未就緒為 503 |
| `POST /api/auth/login` | `{username,password}`。成功為 204 並設定 Cookie。連續請求受速率限制，429 提供 `Retry-After` |
| `POST /api/auth/initial-password` | `{currentPassword,newPassword}`。限主機本機，成功為 204 |
| `POST /api/auth/accounts` | `{username,password,role}`。限管理員，成功為 201 |
| `POST /api/auth/logout` | 登入後可呼叫，成功為 204 並清除 Cookie |
| `GET /api/auth/permissions` | `{control,import,passwordChangeRecommended}` |
| `GET /api/licensing/request` | 管理員下載授權申請 JSON |
| `GET /api/licensing/status` | 管理員查詢授權狀態或額度 |
| `POST /api/licensing/import` | 管理員提交 `{payload,signature}` 簽章授權 |
| `GET /api/audit?limit=50` | 管理員唯讀查詢，`limit` 為 1–200 |

## 點位、圖控及警報

| 方法與路徑 | 請求或回應 |
|---|---|
| `GET /api/points/{pointId}/latest` | 最近一筆 `{pointId,sampledAt,value,quality}` |
| `GET /api/points/{pointId}/history` | 選填 `from`、`to`、`limit`，回傳按時間排序的採樣陣列 |
| `POST /api/points/activation` | 具匯入權限可送 `{pointIds,enabled}` |
| `PUT /api/simulator/{address}` | 管理員寫入模擬來源，`{value}`，可用 null 模擬失聯 |
| `GET /api/graphics` | 圖控頁面陣列 |
| `GET /api/graphics/{slug}` | `{slug,title,version,backgroundPath,placements}` |
| `PUT /api/graphics/{slug}` | 具匯入權限可送 `{title,version,image,placements}`。圖檔為 `{mediaType,base64}`，點位為 `{pointId,x,y}` |
| `GET /api/graphics/{slug}/background` | 回傳圖片位元組，也可直接使用 `backgroundPath` |
| `GET /api/graphics/{slug}/samples` | 回傳該頁點位的最新狀態與品質 |
| `POST /api/alarms/rules` | 具匯入權限可送 `{name,category,priority,pagePath,sources}`，來源為 `{pointId,activeValue}` |
| `GET /api/alarms/points` | 規則可引用的點位清單 |
| `GET /api/alarms/live` | 即時警報快照 |
| `GET /api/alarms/history` | 選填 `from,to,category,pointId,deviceId,priority,limit,offset` |
| `GET /api/alarms/{id}/event` | `{alarm,playlistPath}`，未具攝影機權限時不提供播放清單路徑 |
| `POST /api/alarms/{id}/acknowledge` | 具控制權限可確認警報 |
| `GET /api/cameras/{camera}/{asset}` | 具攝影機權限可讀取同來源 HLS 播放清單或影像分段 |

## 控制與分析

| 方法與路徑 | 請求或回應 |
|---|---|
| `POST /api/points/{pointId}/control` | 送 `{value}`。需要控制權限及點位允許的角色。結果含 `outcome,feedback,observedValue` |
| `GET /api/control/interlocks/{id}` | 具匯入權限可讀取連動規則 |
| `PUT /api/control/interlocks/{id}` | 具匯入權限可送 `{revision,enabled,definition}`，資料結構見[開發規範](./code-organization.md) |
| `GET /api/reliability/devices` | 可靠度報表可選設備 |
| `GET /api/reliability/devices/{deviceId}/binding` | 運轉與故障訊號綁定 |
| `PUT /api/reliability/devices/{deviceId}/binding` | 具匯入權限可送 `{operatingPointId,operatingValue,faultPointId,faultValue,validForSeconds}` |
| `GET /api/reliability/devices/{deviceId}/report` | 必填 `from,to`，回傳可靠度及區間明細 |
| `GET /api/energy/points/{pointId}/usage` | 必填 `from,to`，水電累積表趨勢，詳見下節 |

### 水電用量查詢

使用圖控的原始點位 ID。呼叫端應指定累積用量點，電力類別以 kWh 表示，給排水類別以 m³ 表示。範圍包含兩端採樣，最多 10,000 筆，超出或起訖順序無效為 400，點位不存在或設備類別不符為 404。

回應的 `from/to` 是請求範圍，`observedFrom/observedTo` 是實際採樣涵蓋的範圍。後端對相鄰的有效、非負累積讀值取差。缺資料為 `missing`，計數倒退為 `counterDecreased`，兩者的區間 `usage` 為 null。 `total` 加總有效差值，無有效區間時為 null。圖表應顯示採樣涵蓋範圍及品質，以區分區間缺口與實際零用量。

```json
{
  "pointId": "31f3c46d-a686-43d3-8726-c460eb0be379",
  "unit": "kWh",
  "from": "2026-01-01T00:00:00Z",
  "to": "2026-01-01T01:00:00Z",
  "observedFrom": "2026-01-01T00:00:00Z",
  "observedTo": "2026-01-01T01:00:00Z",
  "total": 5,
  "intervals": [
    { "from": "2026-01-01T00:00:00Z", "to": "2026-01-01T01:00:00Z", "usage": 5, "quality": "good" }
  ]
}
```

## 即時更新

目前使用 HTTP 快照或輪詢。警報輪詢 `/api/alarms/live`，圖控輪詢 `/api/graphics/{slug}/samples`，個別點位輪詢 `/api/points/{pointId}/latest`。每次重新上線後可重新讀取快照；收到 401 時回到登入流程。

SignalR 是待實作的後端項目。目前沒有可連線的 Hub、WebSocket 路徑或事件合約。完成後需補齊 Hub 路徑、認證方式、事件格式、訂閱權限及重連補資料的行為，再供前端整合。
