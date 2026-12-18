# api-architecture Specification

## Purpose

規範後端 API 以控制器為單位組織、回應契約一致，並由各模組自行註冊，讓新增與維護 API 時有統一的結構可循。

## Requirements

### Requirement: Controller-based API structure

SCADA HTTP API SHALL 使用 ASP.NET Core Controller-based Web API 作為模組端點的標準結構。每個 Controller SHALL 只處理 HTTP 邊界、模型繫結、回應格式及授權宣告，業務流程 SHALL 經由可測試的模組服務執行。

#### Scenario: Existing API remains callable after migration

- **WHEN** 前端以現有 URL 與 HTTP 方法呼叫已遷移的 API
- **THEN** 伺服器回傳與遷移前相容的成功資料、狀態碼及錯誤格式

### Requirement: Consistent API contracts

遷移 SHALL 保留現有 API 的路徑、HTTP 方法、JSON 欄位名稱、驗證規則、授權需求及登入狀態行為。新增 API SHALL 依相同 Controller、DTO、Service 與授權分層規則實作。

#### Scenario: Frontend regression verification

- **WHEN** 現有 Web BDD 測試呼叫登入、警報、圖控及可靠度 API
- **THEN** 測試可在不改變 API 呼叫契約的情況下通過

### Requirement: API module registration

API SHALL 由 ASP.NET Core 的 Controller discovery 與明確的服務註冊組成。移除模組端點的 Minimal API 註冊前，對應 Controller、服務、授權及測試 SHALL 已完成。

#### Scenario: New module follows the standard

- **WHEN** 後續加入設備控制、排程或連動 API
- **THEN** 開發者可依既有 Controller 與 Service 分層加入端點，而不需建立另一套端點註冊模式
