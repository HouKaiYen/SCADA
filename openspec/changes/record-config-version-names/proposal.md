## Why

操作紀錄已記下專案檔匯出、匯入、設定存檔與還原，但看不出是哪一份存檔：匯出與刪除只有識別碼，匯入與還原只有「工程設定存檔」。日後要查「誰把哪一份設定帶出去、還原成哪一份」時沒有答案。

## What Changes

- 存檔、刪除、匯出、匯入與還原的操作紀錄都記下存檔名稱，存檔刪除後仍看得到。
- 還原失敗也記下當時要還原的存檔。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `config-versions`：新增存檔操作紀錄的內容要求。

## Impact

- 後端：Audit 模組可由動作指定對象，ConfigVersions 模組提供存檔名稱。
- API 路徑與資料表不變。畫面沿用既有的對象欄位。
