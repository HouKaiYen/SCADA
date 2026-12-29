## Why

通訊連線列的「存成設定檔」目前讀取設備點位，工程人員無法直接重用通訊位址與模組的讀取設定。

## What Changes

- 在②從 Modbus 模組或 BACnet 設備下載通訊模組設定檔，並可在相同協定的通訊位址區套用。
- 在③提供現有的「存成設備設定檔」入口。

## Capabilities

### Modified Capabilities

- `device-templates`：區分通訊模組設定檔與設備設定檔的操作位置與內容。

## Impact

影響通訊工作區與設備點位頁。通訊模組以獨立的 JSON 格式攜帶，套用沿用現有通訊配置與錯誤回報。
