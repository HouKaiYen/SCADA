# Proposal

## Why

目前的 Git hook 已接受中文摘要，但專案未明定提交訊息應使用的語言。統一採用繁體中文，方便團隊閱讀提交歷史。

## What Changes

- 在儲存庫的協作規範記載，人工與代理撰寫的新提交以繁體中文寫標題摘要，有正文時也以繁體中文撰寫。
- 保留 `type(scope): 摘要` 格式。必要的技術術語、識別字、路徑和票號可沿用原文。
- 以現有 Git hook 測試確認含繁體中文的提交訊息可以通過格式檢查。

## Capabilities

### New Capabilities

### Modified Capabilities

## Impact

涉及儲存庫提交規範與現有的 Windows Git hook 測試。既有提交歷史與 SCADA 應用程式行為維持原狀。
