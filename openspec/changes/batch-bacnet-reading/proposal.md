## Why

BACnet 採集逐點讀取，每個點位各開關一次連線。單台設備點位多時，一輪會超過一秒；設備離線時每個點位各等約 2 秒，100 個點位要 200 秒才輪完，恢復後很久才有讀值。點位與設備會增加到上萬，須一次讀取多個物件。

## What Changes

- 同一台設備每輪共用一次連線，並以 ReadPropertyMultiple 一次讀取多個物件。
- 設備不接受一次讀取多個物件時，自動縮小數量或改為逐一讀取，工程人員不需設定。
- 設備沒有回應時不再逐點等待，其餘點位直接標示逾時。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `bacnet-objects`：新增批次讀取、不支援時的處理與設備沒有回應時的處理。

## Impact

- 後端：`BacnetDriver`、採集服務與工程區的目前數值讀取。
- 畫面、API、資料庫與控制命令不變。
