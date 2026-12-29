# Proposal

## Why

LocalAccounts.cs 目前位於 Scada.Server 根目錄，集中 HTTP 路由、驗證設定、密碼流程及 SQL。隨授權、點位和警報模組增加，應建立共同的程式碼結構，讓開發者能依功能找到程式、測試和資料存取責任。

## What Changes

- 制定 SCADA 的程式碼目錄、命名、模組依賴與測試規範。
- 以帳號模組作為第一個套用案例，將組合、HTTP、帳號流程與資料存取分到明確的檔案。
- 在既有 CI 中驗證可自動檢查的結構規則，以既有 BDD 驗收帳號行為相容性。

## Capabilities

### New Capabilities

### Modified Capabilities

## Impact

影響 Scada.Server 原始碼結構、專案開發規範與品質檢查。帳號 API、Cookie、授權規則、資料表與既有資料沿用原有契約。
