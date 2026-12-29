# Proposal

## Why

授權綁定 USB 隨身碟，不綁電腦（使用者決定 2026-12-25），客戶可自行換電腦還原；取代先前的離線綁機授權（匯出申請檔、匯入簽章授權檔、額度更新）與點位額度檢查（build-scada-v1 任務 2.2、2.3），但沒有任何畫面，工程人員無法在現場申請、匯入授權或查看額度使用情形。

前端可操作範例已完成並經使用者確認。

## What Changes

- 工程區新增「軟體授權」頁，頂端導覽列可進入。
- 顯示授權狀態、期限、授權隨身碟與點位額度的已用／上限、使用率及警示等級。
- 下載申請檔；匯入授權檔，已有授權時先確認額度變更。
- 匯入失敗一律顯示同一個錯誤訊息，與後端一致。
- 預覽版另有產生示範授權檔與清除授權的工具，正式版不提供。

## Capabilities

### New Capabilities

- `license-page`：軟體授權頁的狀態顯示、申請檔下載與授權檔匯入。

### Modified Capabilities

<!-- 無：授權的發證、驗證與額度規則仍由 build-scada-v1 的 access-and-licensing 規範 -->

## Impact

- 前端：`web/src/features/licensing`、`web/src/app/preview-routes.tsx`、`web/src/app/PreviewWorkspace.tsx`。
- 後端：沿用既有 `/api/licensing`（`request`、`status`、`import`）；需補額度已用數量的查詢，並依角色決定調整授權 API 的權限。
- 範圍外：額度計算方式（待販售方案確定）、發證工具。
