# Proposal

## Why

電表、水表、空調閘道等常用設備，一台常有多個迴路，逐一在 ② 建立位址、在 ③ 建立設備與點位既慢又容易出錯。後端目前每個點位單獨讀取一個暫存器，多迴路設備輪詢會超時。使用者已試用前端範例，2026-12-14 決定以「設備設定檔＋匯入」建立常用設備，並改為批次讀取。

## What Changes

- 新增「設備設定檔編輯器」：與案場資料無關，可新建、開啟、編輯並存成 JSON 檔（一個型號一個檔），內容為點位表、迴路數與間距、讀取區塊大小，可在任何案場使用。
- ② 新增「匯入設備」：選設定檔、連線（現有或新 IP）、Unit ID、迴路、設備名稱與頁面，預覽後一次建立連線、通訊模組、位址，以及 ③ 每個迴路的設備與點位。問題一次全部列出，有問題時整批不匯入。
- Modbus 採集改為依模組的區塊大小合併相鄰位址批次讀取，並在同一輪內重用連線。
- 不支援：MS/TP 路由、次要連線、封包或接收延遲。

## Capabilities

### New Capabilities

- `device-templates`：設備設定檔的格式、編輯、檢查，以及依設定檔匯入設備。
- `modbus-batch-reading`：依區塊大小合併相鄰位址的批次讀取與連線重用。

### Modified Capabilities

（無）

## Impact

- 前端：`features/device-files/`、`features/io/device-template*.ts`、`features/communication/DeviceImportDialog.tsx`（範例已完成，改接 API）。
- 後端：`Modules/Acquisition/Modbus`（`ModbusDriver` 批次讀取與連線重用）、`PointSampler`；通訊模組新增區塊大小；匯入 API。
- 依賴：`add-communication-connections`（連線、模組、位址、逾時重試）、`add-equipment-point-mapping`（設備與點位發布）、`add-site-floor-config`（頁面）、`add-subsystem-graphics`（電表與水表）。
