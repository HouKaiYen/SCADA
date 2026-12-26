## Why

即時警報目前一次讀取全部內容，每次警報變化又整份重讀；累積數萬則時傳輸量很大，而值班人員平時只需要知道此刻有幾則。系統也只能一則一則確認，大量警報無法處理。

## What Changes

- 即時推送只通知「警報有變化」與新發生的警報；目前則數改由輕量的 API 取得。
- 即時警報清單改為每次向伺服器讀 100 則，往下再接續讀取，不再整份下載。
- 圖控只讀取畫面上點位的警報，不需要整份清單。
- 即時警報頁可依子系統與等級篩選，並提供「全部確認」。
- 短時間大量發生警報時，推送只帶最急迫的幾則，其餘以則數呈現。

## Capabilities

### New Capabilities

- `alarm-acknowledgement`: 一次確認多則警報的範圍、權限與紀錄。

### Modified Capabilities

- `alarm-bell`: 則數由伺服器計算；清單分批向伺服器讀取；大量警報時的推送方式。

## Impact

- 後端：`Modules/Alarms`、`Modules/Realtime`；新增警報則數與批次確認的 API，`GET /api/alarms?state=active` 改為分批。
- 前端：`features/alarms`、圖控的點位警報、登入頁的警報則數。
- 訪客與僅供查看的端點清單、`tools/deployment/Caddyfile.scada` 需同步。
