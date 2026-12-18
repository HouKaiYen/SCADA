# Design

## Context

目前 `src/Scada.Server` 以 `Program.cs` 呼叫各模組的 `Map...` 方法註冊 Minimal API。前端已使用帳號、警報、圖控、攝影機事件及可靠度 API，這些契約需要在架構調整後保持相容。

## Goals / Non-Goals

**Goals**

- 建立可按模組尋找的 Controller、DTO 與 Service 結構。
- 維持現有前端 API 契約與權限行為。
- 讓控制、排程與連動等後續 API 有一致的擴充位置。

**Non-Goals**

- 不在本變更中新增設備控制、排程或連動功能。
- 不更換資料庫、認證機制或前端框架。

## Decisions

- 啟用 `AddControllers()` 與 `MapControllers()`，遷移 Accounts、Licensing、Point Activation、Acquisition、Alarms、Graphics、Camera Stream 與 Reliability 的 28 個 HTTP 端點。部署探針 `GET /api/health` 和 SPA fallback 繼續由主機映射。
- DTO 留在 API 邊界，資料庫 Entity 不直接作為公開回應模型。
- 業務服務以建構式注入使用 `ScadaDbContext`、背景服務及既有模組元件，保留現有授權政策名稱。
- 每個模組的 Controller 和原 Minimal API 映射在同一變更中切換，執行相容性測試再交付。避免同一路徑同時註冊兩種映射。
- 保留既有 JSON camelCase、空白 400、415、401／403、登入限制與 Cookie 行為，攝影機端點保留串流、重新導向與標頭處理。以 `web/tests/bdd.mjs` 驗證請求契約及前端相關使用情境。
- 前端不因本次架構調整更換 URL 或呼叫格式。
