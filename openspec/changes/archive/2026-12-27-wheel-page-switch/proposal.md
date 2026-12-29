## Why

子系統有多個頁面時，每換一頁都要對準按鈕點一下；連續巡看各樓層時，用滑鼠滾輪切換較快。

## What Changes

- 游標在圖控左側的頁面導覽上時，滾輪一格切換到上一頁或下一頁，到頭尾停住。
- 游標在內容區時，滾輪維持原本的捲動。

## Capabilities

### Modified Capabilities

- `site-pages`：圖控依配置呈現頁面

## Impact

僅前端 `web/src/features/graphics` 的頁面導覽；沒有資料或 API 變更。
