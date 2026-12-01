# Spec Delta

## Purpose

在無網際網路的案場部署單機系統，讓監控服務在 Windows 開機後自行運作，並讓登入的操作員查看服務狀態。

## ADDED Requirements

### Requirement: 離線安裝與自啟

安裝包 SHALL 包含所需執行元件與 PostgreSQL，並註冊自動啟動的 Windows Service。

#### Scenario: 離線安裝與自啟驗收

- **WHEN** Windows 測試主機離線安裝後重開機並停在登入畫面
- **THEN** 服務自動啟動，授權已啟用時可從區網登入 Web 並看到模擬採集更新

### Requirement: 通知區狀態

通知區程式 SHALL 顯示啟動中、運行中或異常，並提供開啟 Web 的入口。

#### Scenario: 通知區狀態驗收

- **WHEN** 使用者登入 Windows
- **THEN** 通知區顯示服務實際狀態並可開啟 Web

### Requirement: 區網存取與服務權限

單機部署 SHALL 使用 HTTPS，限制 Web 僅由核准網段存取，PostgreSQL 僅接受本機連線。安裝指南 SHALL 說明操作網段與設備網段隔離。服務執行帳號僅取得運作所需權限，資料庫、設備及攝影機憑證僅供獲授權的服務存取。

#### Scenario: 離線案場網路驗收

- **WHEN** 測試主機斷開外網，並從核准與未核准網段分別嘗試存取
- **THEN** 核准網段可透過受信任的 HTTPS 連線使用 Web，未核准網段無法連線，其他主機無法直連資料庫，既有採集與告警繼續運作

### Requirement: 離線驗證安裝與更新

安裝與更新流程 SHALL 能離線驗證發布者簽章與套件完整性。更新前建立可還原備份，並提供恢復上一版的流程。

#### Scenario: 更新驗證與回復

- **WHEN** 管理員離線驗證遭修改的更新包，或已通過驗證的更新安裝失敗
- **THEN** 前者在套用前遭拒，後者可依回復流程恢復上一版服務與相容資料
