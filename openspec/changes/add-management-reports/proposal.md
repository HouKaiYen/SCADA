## Why

系統目前只能匯出警報歷史，管理者無法取得每日、每月的營運彙整。智慧建築評估手冊 2024 年版的基本規定 2.3.2 要求能產製管理報表。使用者 2026-12-27 決定製作，取代先前「水電報表匯出不做」的決定。

## What Changes

- 監控區「警報與紀錄」新增「報表」頁，可產生日報、月報與年報，先預覽再匯出（Excel、CSV 或 JSON）或列印。
- 報表內容包含用電用水、環境與設備數值、警報統計與設備運轉，可選擇要納入的項目。

## Capabilities

### New Capabilities

- `management-reports`: 日、月、年管理報表的內容、預覽、匯出與權限。

### Modified Capabilities

無。

## Impact

- 相依：`add-value-trends` 的每小時統計須先完成，數值統計才不必讀取全部原始讀值。
- 後端：新增 `Modules/Reports`，重用能源用量、費率試算、警報與可靠度的既有計算；匯出使用 `add-record-export` 的共用功能。
- 前端：新增 `features/reports`、監控區路由與側邊選單。
- 財務、郵務、訪客等物業管理功能不在範圍內。
