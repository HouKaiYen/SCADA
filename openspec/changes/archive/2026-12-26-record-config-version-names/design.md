## Context

操作紀錄由 AuditMiddleware 統一寫入，對象取自路由上的識別碼。各模組以 IAuditTargetNameSource 提供名稱，寫入時一併保存當時的名稱。

## Goals / Non-Goals

**Goals:** 存檔相關紀錄都有名稱，沿用現有的名稱機制。

**Non-Goals:** 不補寫既有紀錄；不改操作紀錄的畫面。

## Decisions

- 匯入與存檔的識別碼在執行後才產生，還原的識別碼在請求內容。動作把識別碼放進 HttpContext.Items，由 AuditMiddleware 採用，與既有的操作名稱、摘要做法一致。
- 不把存檔名稱寫進摘要：摘要只在成功時保存，且存檔改由名稱來源提供後，查詢與其他對象一致。

## Risks / Trade-offs

- 既有紀錄沒有保存名稱：存檔仍在時顯示目前名稱，已刪除時顯示「已刪除（識別碼前 8 碼）」。
