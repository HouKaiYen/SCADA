## Context

各頁直接使用 `<input type="date|month|time|datetime-local">`，選擇視窗由瀏覽器繪製，無法套用系統樣式。

## Goals / Non-Goals

**Goals:** 同一種外觀；可點選也可直接輸入；傳遞的值與原本相同。

**Non-Goals:** 不提供日期區間一次拖選；不調整各頁的查詢邏輯。

## Decisions

- 放在 `shared/date-fields`，對外提供 `DateField`、`MonthField`、`TimeField`、`DateTimeField` 與可直接放在頁面上的 `MonthGrid`。
- 月曆採用 `react-day-picker`，鍵盤操作與語系由套件處理；月份與時間清單結構簡單，以按鈕組成。
- 選擇視窗畫在最上層，位於對話框內時留在同一個對話框，避免被裁切或遮住。
- 由 ESLint 禁止在其他位置使用瀏覽器內建的日期與時間欄位。

## Risks / Trade-offs

- [輸入到一半就觸發查詢] → 輸入完整才送出，離開欄位時補齊寫法，無法辨識則還原。
