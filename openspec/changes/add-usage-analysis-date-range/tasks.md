# Tasks

## 1. 後端自訂區間查詢

- [x] 1.1 先以 BDD／整合測試覆蓋 `GET /api/meter-usages` 的自訂 `from`／`to`、案場時區邊界、超過 366 天、未來日期與日期顛倒驗證，再實作讀取器與控制器參數；以對應 Energy 測試及既有測試套件通過驗證
- [x] 1.2 更新 API schema／型別，使 `meter-usages` 的日期參數與回應契約反映自訂區間；以 typecheck 或 schema 產生檢查確認無錯誤

## 2. 前端用量分析日期控制

- [x] 2.1 先在 `EnergyAnalysis.test.tsx` 寫出自訂日期輸入、合法查詢參數與不合法時不發送請求的失敗測試，再加入日期狀態、錯誤提示與查詢條件；以該組件測試通過驗證
- [x] 2.2 保留快捷期間與即時分析行為，補齊自訂日期切回快捷期間及 loading／上一筆資料保留的測試；以 energy 組件測試、lint 與 typecheck 通過驗證
- [x] 2.3 調整日期欄位與分析側欄的響應式樣式，確認桌面與窄螢幕不產生橫向捲軸；以現有前端 build 通過驗證

## 3. 整合驗證

- [x] 3.1 執行前端 test、lint、typecheck、build 與後端相關測試，確認規格情境及既有功能均通過；檢查 `git diff` 僅包含本 change 與必要測試／schema 變更

## Workflow follow-up

- 依專案規範完成 code review 與本機提交後，再以 `openspec-archive-change` 歸檔此 change。
