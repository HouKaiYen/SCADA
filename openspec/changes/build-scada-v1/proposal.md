# Proposal

## Why

建立可在無網際網路的 Windows 案場安裝與操作的商用 Web SCADA。首版以模擬設備驗證從點位配置、即時監控、警報到控制與報表的完整流程。

## What Changes

- 加入單機離線安裝、開機自啟、通知區狀態、帳號權限及離線 USB 點位授權。
- 加入設備與點位管理、批次匯入、Web 圖控編輯、攝影機事件頁及專案備份還原。
- 加入即時警報、優先跳圖、警報歷史查詢、排程與可配置的跨系統設備連動。
- 加入可靠度與運轉時數、水電用量及可配置兩或三階段的需量卸載模擬折線圖。
- 首版交付範圍包含固定公網 IP 的 HTTPS 入口，以及由 add-scada-role-permissions 落實的細項授權。
- 後續範圍包含實機驗收、雙機自動接手、手機 App 圖控查看、設備控制與警報推播、AI 讀取 CAD 與通訊點表，以及物管。消防頁呈現警報與設備回饋，現場消防控制由既有消防系統負責。

- 導入版控 Git hook、C# 與 Web lint 及 CI 合併檢查。首版驗收包含區網防護、權限與稽核、加密備份及離線更新簽章。

## Capabilities

### New Capabilities

- `windows-deployment`：離線部署、Windows 自啟與狀態提示。
- `access-and-licensing`：帳號、權限與點位授權。
- `point-management`：設備採集、系統分類與點位匯入。
- `graphics-and-video`：圖控編輯與攝影機事件頁。
- `alarm-management`：警報生命週期、跳圖和歷史查詢。
- `equipment-control`：排程、一般連動與設備回饋。
- `project-backup`：專案備份與還原。
- `reliability-analysis`：設備可靠度與運轉統計。
- `energy-management`：水電用量與需量卸載模擬。

### Modified Capabilities

## Impact

新增 Windows 安裝包、C# 服務、Web 介面、PostgreSQL 資料結構、通訊驅動與模擬設備。使用 Gitflow 管理開發與發行。
