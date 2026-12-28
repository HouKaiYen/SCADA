# Proposal

## Why

② 新增通訊模組時，欄位旁只有「取消」，儲存鈕在畫面右上角，使用者找不到，也就看不到存檔後才出現的建立位址區塊。「匯入設備」只能從電腦選檔案，不能直接選系統內建的設備設定檔。

## What Changes

- 通訊連線、通訊模組與 BACnet 設備的表單，在「取消」旁加上「儲存」；頁首的儲存鈕保留。
- 「匯入設備」可直接選內建設定檔，也可從電腦選檔案。

新增模組時選設定檔，以及把自製設定檔存進系統，先以範例確認操作方式，再補進本 change。

## Capabilities

### Modified Capabilities

- `shared-ui-controls`: 清單中的小表單在欄位旁也有儲存鈕。
- `device-templates`: 匯入設備可選內建設定檔。

## Impact

- 前端：共用儲存元件、`features/communication` 的三個表單、`features/device-templates` 的匯入視窗。伺服器與資料庫不變。
