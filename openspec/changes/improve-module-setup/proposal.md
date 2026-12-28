# Proposal

## Why

② 新增通訊模組時，欄位旁只有「取消」，儲存鈕在畫面右上角，使用者找不到，也就看不到存檔後才出現的建立位址區塊。新增連線後也要自己展開才能新增模組。

設備設定檔只能從「匯入設備」使用，內建的不能直接選；工程人員自己做的設定檔只存在自己的電腦，每次都要重新選檔案，換一台電腦就找不到。

## What Changes

- 通訊連線、通訊模組與 BACnet 設備的表單，在「取消」旁加上「儲存」；頁首的儲存鈕保留。
- 「匯入設備」可直接選內建設定檔，也可從電腦選檔案。
- 新增通訊模組時可選設備設定檔，儲存後一次建立模組、位址與設備點位；不選時照舊，存檔後直接建立位址。
- 新增連線儲存後，直接展開並開啟新增通訊模組的表單。
- 自己製作或匯入的設定檔存進系統，每台電腦登入都能選用；內建設定檔隨軟體更新增加。
- 設定檔編輯器改為清單，管理內建與自己匯入的設定檔。

以上操作方式已由使用者以範例確認（2026-12-28）。

## Capabilities

### Modified Capabilities

- `shared-ui-controls`: 清單中的小表單在欄位旁也有儲存鈕。
- `device-templates`: 內建設定檔、自製設定檔保存在系統、設定檔清單。
- `communication-connections`: 新增模組時選設定檔；新增連線後接著新增模組。

## Impact

- 前端：共用儲存元件、`features/communication` 的表單與模組清單、`features/device-templates`、② 通訊連線頁。
- 伺服器：`DataImport` 新增自製設定檔的讀寫（`/api/device-templates`）；設備匯入可帶設定檔名稱，並回傳建立的模組。
- 資料庫：新增 `scada_device_templates` 與 `scada_device_template_points`；`scada_modbus_devices` 新增 `template_name`。
- 外部入口：核准路徑加入 `/api/device-templates`。
