# Tasks

## 1. 前端範例

- [x] 1.1 軟體授權頁：授權狀態、主機識別碼、額度已用／上限與警示等級、下載申請檔、匯入授權檔與額度變更確認、一致的錯誤訊息、預覽工具。以 `license.test.ts` 驗證申請檔格式、授權檔讀取（含別台主機與各種格式錯誤）與額度等級。

## 2. 後端與串接

- [ ] 2.1 新增額度已用數量的查詢，計算方式依販售方案確定後的 access-and-licensing 規則。
- [ ] 2.2 `/api/licensing` 改為只開放工程人員（原為 administrator），其他帳號的請求被拒並記錄稽核。
- [x] 2.3 以 `/api/licensing` 的 `request`、`status`、`import` 取代瀏覽器暫存，移除預覽工具；處理 503（未設定驗證公鑰）的提示。在瀏覽器驗證規格情境並執行 lint、typecheck、test、build。
