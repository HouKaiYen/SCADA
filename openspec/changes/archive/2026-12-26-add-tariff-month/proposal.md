## Why

電價分析與水費分析只能看本月至今，無法查看過去月份的帳單試算，也無法與收到的帳單核對。

## What Changes

- 電價分析與水費分析可選擇月份，預設本月至今。
- 過去月份依該月的用量、季節、離峰日與費率版本試算。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `utility-tariff-analysis`: 新增查看指定月份。

## Impact

- 前端：能源管理的電價分析與水費分析。接口 `/api/billing-usages/{kind}` 已支援月份，後端與資料不變。
