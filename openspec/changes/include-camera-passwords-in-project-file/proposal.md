# 專案檔保留攝影機密碼

## Why

專案檔不含攝影機密碼，換電腦還原後要逐台重新輸入。使用者希望專案檔可以保留（2026-12-25）。

## What Changes

- 匯出專案檔時可設定一組專案檔密碼，攝影機密碼加密後放進檔案。
- 匯入時輸入同一組密碼即可還原；忘記時仍可匯入其他設定。

## Capabilities

### Modified Capabilities

- `config-versions`：專案檔匯出與匯入可包含加密的攝影機密碼。

## Impact

- 伺服器 `Modules/ConfigVersions`、`Modules/Cameras` 的密碼保護，前端 `web/src/features/config-versions`。
- 專案檔格式增加選填的加密內容，舊專案檔仍可匯入。
