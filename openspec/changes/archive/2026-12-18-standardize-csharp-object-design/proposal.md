# Proposal

## Why

後端大量使用隱含區域變數型別，服務也直接依賴 PostgreSQL 實作與主機識別。明確型別與聚焦的介面會讓模組依賴、可替換性及測試邊界更容易審閱。

## What Changes

- 將明確型別、封裝、單一職責、介面隔離與依賴反轉納入 C# 程式碼規範。
- 設定 .editorconfig 及既有 CI，攔截可用明確型別表示的 var 宣告。
- 套用至目前 C# 來源，先重構帳號儲存與離線授權主機識別兩個介面邊界。
- 為後續 Modbus、BACnet 與模擬來源定義共同介面原則。

## Capabilities

### New Capabilities

### Modified Capabilities

## Impact

影響後端來源、開發規範、格式檢查和測試。保留前端契約、帳號授權、資料庫遷移與離線授權交易行為。
