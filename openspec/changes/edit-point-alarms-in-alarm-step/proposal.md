# Proposal

## Why

建置流程「警報」步驟的警報總表列出全案場的點位警報，但點位的警報條件、等級與文字只能在「設備與點位」修改。點選點位名稱會離開「警報」步驟，改完還要再切回來，逐一檢查警報時很費工。使用者已試用前端範例並確認做法。

## What Changes

- 在「警報」總表點選點位名稱時，不離開這一步，改在畫面右側開啟該點位的警報設定側邊欄，修改後立即儲存並更新總表。
- 側邊欄只有警報相關設定：狀態文字或單位、產生警報、觸發條件或門檻、等級、警報開關與警報文字；通訊位址、解碼等其他設定提供前往「設備與點位」的連結。
- 側邊欄與「設備與點位」的點位編輯器共用同一組警報設定欄位，兩邊行為一致。

不在本次範圍：

- 其他步驟中前往「設備與點位」的連結（子系統及頁面、能源管理、電梯）維持跳頁，試用後再決定是否套用。
- 警報資料、群組規則與預設文字規則不變。

## Capabilities

### New Capabilities

- `alarm-step-point-settings`：在「警報」步驟以側邊欄修改點位的警報設定。

### Modified Capabilities

（無。`compact-alarm-tables` 尚未封存，其中「點位名稱為前往設備與點位的連結」的敘述改為不指定開啟方式，見 design.md。）

## Impact

- 前端：`web/src/features/alarms/`（`PointAlarmDrawer`、`AlarmOverview`）、`web/src/app/pages/setup/`（`AlarmPage`）、`web/src/features/equipment/`（抽出 `PointAlarmFields`，`PointEditor` 改用它）。
- 後端：無新增 API；側邊欄的儲存與「設備與點位」相同，改接 API 時沿用設備點位 API。
