# Proposal

## Why

目前 SCADA 後端使用 ASP.NET Core Minimal API。隨著帳號、警報、圖控、採集、可靠度及後續設備控制功能增加，需要統一且容易由團隊維護的 API 結構。

## What Changes

- 將既有前端使用的 API 逐步遷移至 ASP.NET Core Controller-based Web API。
- 保留現有 URL、HTTP 方法、JSON 契約、授權規則及錯誤行為，避免前端需要同步改寫。
- 將 HTTP 邊界、DTO、驗證、授權與模組服務責任分開。
- 為後續設備控制、排程與連動 API 建立一致的擴充方式。

## Impact

影響 `src/Scada.Server` 的 API 註冊與模組結構，並需要以現有 Web BDD 與建置檢查驗證相容性。此次變更不包含新增設備連動業務功能。
