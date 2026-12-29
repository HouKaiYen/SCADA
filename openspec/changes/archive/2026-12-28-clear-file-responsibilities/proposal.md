## Why

模組分層完成後，逐檔檢查後端與前端的職責，發現兩類問題：

- 同一條規則寫在好幾個檔案，或流程寫在 Controller 與畫面元件裡，改一處容易漏掉另一處。
- 檢查途中確認了七個實際錯誤，其中「點表匯入只按預覽，操作席就收到警報已復歸」會讓仍在發生的警報停止提醒。

## What Changes

錯誤修正：

- 點表與設備匯入在整批存檔後才通知警報復歸；預覽或失敗不通知。
- 通訊位址備註離開欄位時才儲存，打字中途不會掉字。
- 儲存途中的新修改保留為未儲存，不標成已儲存。
- 能源卡片順序遇到他人更新時，改顯示最新順序。
- 虛擬按鍵改類型而儲存失敗時，保留原本的開關狀態。
- 需量卸載發出的控制在控制紀錄標示為「需量卸載」，不再顯示成「手動」。
- 設定變更時，查詢中的舊點位清單不會再存回快取。

職責整理（功能、畫面、網址、權限、資料表不變）：

- 後端：Controller 只處理請求與回應；流程移到 Service，判斷規則移到規則類別；重複的規則合併成一份。
- 前端：元件只負責畫面；計算與判斷移到 `model/`，讀寫與狀態流程移到 `hooks/`；`app/pages` 只負責組合。

## Capabilities

### New Capabilities

- `file-responsibilities`：後端與前端各類檔案該負責的事。

### Modified Capabilities

- `api-architecture`：兩段式匯入的警報通知時機。
- `frontend-data-access`：儲存途中又修改時的處理。
- `control-history`：需量卸載的來源名稱。
- `virtual-buttons`：改類型失敗時保留狀態。
- `communication-connections`：位址備註的儲存時機。
- `energy-usage-analysis`：卡片順序衝突的處理。
- `realtime-monitoring`：設定變更後的點位清單。

## Impact

- 後端各模組的內部檔案與註冊；前端 `features/`、`app/pages/`、`shared/lib/`。
- API 路徑、請求與回應、資料表都不變。
- `docs/development/code-organization.md` 補充檔案職責。
