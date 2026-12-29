## Why

採集服務每秒才開始一輪讀取。讀得快的設備每輪空等將近一秒，序列線讀完後也要等下一個整秒，變化最多晚一秒才發現。設備通訊應由鮑率、點位數與逾時決定速度，持續讀取。

## What Changes

- 每條 Modbus 連線與每台 BACnet 設備各自持續讀取：讀完一輪，休息設定的「每輪間隔」後立即讀下一輪，不等待其他連線。
- 連線設定新增「每輪間隔」（毫秒）：序列線預設 0，Modbus TCP 與 BACnet 預設 100，可設 0 到 60,000。
- 讀到變化立即判斷警報與連動，不等待存檔。
- 數值點位最多每秒存檔一次；狀態點位每次改變都存檔。水電表照原本的固定週期記錄。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `communication-connections`：新增持續讀取與每輪間隔。
- `change-driven-evaluation`：判斷時機由存檔後改為讀到後，負載需求改以連續讀取描述。
- `point-history-recording`：新增數值點位的存檔頻率上限。

## Impact

- 資料庫：Modbus 連線與 BACnet 設備各加一欄，既有連線套用預設值。
- 後端：採集服務、連線與設備的設定 API。
- 畫面：Modbus 連線與 BACnet 設備的設定表單各加一欄。
