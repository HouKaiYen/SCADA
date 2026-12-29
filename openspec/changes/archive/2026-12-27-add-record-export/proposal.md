## Why

紀錄只能在畫面上查看，無法交給業主、稽核或維護廠商，也不能自行整理。使用者需要把查到的紀錄存成檔案，並依用途選擇格式。

## What Changes

- 所有紀錄頁提供「匯出」，可選 Excel（.xlsx）、CSV 或 JSON：操作、控制衝突、數值清單與曲線、登入、設定變更、警報歷史。
- 匯出內容為目前篩選條件的全部結果，不只畫面上已載入的部分。
- 管理報表使用同一個匯出功能，原本只有 Excel，改為三種格式。
- 每次匯出留下操作紀錄。

## Capabilities

### New Capabilities

- `record-export`: 紀錄與報表匯出的格式、範圍、內容與紀錄。

## Impact

- 前端：新增共用匯出元件與檔案產生，套用到各紀錄頁；新增 Excel 產生套件，按下匯出才載入。
- 後端：新增匯出的稽核紀錄；`tools/deployment/Caddyfile.scada` 需同步。
- `add-management-reports` 的匯出改用此功能，不另外由後端產生 Excel。
