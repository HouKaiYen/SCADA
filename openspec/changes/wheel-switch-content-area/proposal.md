## Why

滾輪切換頁面原本只在左側頁面清單上有效，使用者希望在旁邊的內容區滾動也能換頁，並以動畫看出往上或往下切換。

## What Changes

- 監控區圖控的內容區也可用滾輪換頁；內容還能捲動時先捲動內容，捲到底停一下再滾才換頁。
- 正在輸入或在彈出視窗內滾動時不換頁；工程區編輯時仍只有頁面清單可滾動換頁。
- 換頁時內容依切換方向短暫滑入；作業系統設定減少動態效果時直接切換。

## Capabilities

### Modified Capabilities

- `site-pages`：圖控依配置呈現頁面

## Impact

僅前端 `web/src/features/graphics` 與 `web/src/app/pages/graphics`；沒有資料或 API 變更。
