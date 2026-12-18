# Tasks

## 1. 提交規範

- [x] 1.1 在根目錄 `AGENTS.md` 記載人工與代理撰寫的新提交應採繁體中文摘要及正文。確認文件包含 `feat(scada): 新增即時告警通知`、可省略正文、技術術語可保留原文，以及 Git 自動產生的訊息可沿用原格式。語言要求由協作規範約定，現有 Hook 繼續檢查標題格式。

## 2. Git for Windows 驗證

- [x] 2.1 在 `tests/Test-GitHooks.ps1` 的暫存測試儲存庫提交繁體中文摘要及正文，並讀回訊息比對文字。執行 `pwsh -NoProfile -File tests/Test-GitHooks.ps1`，確認中文訊息能正常提交和讀回，既有拒絕案例仍通過。
