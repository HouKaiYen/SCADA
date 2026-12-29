# Spec Delta

## Purpose

在無網際網路的案場部署單機系統，讓監控服務在 Windows 開機後自行運作，並讓登入的操作員查看服務狀態。

## ADDED Requirements

### Requirement: 離線安裝與自啟

安裝包 SHALL 包含所需執行元件與 PostgreSQL，並註冊 Windows Service。開機後 SHALL 預設自動啟動；工程人員可關閉，規則依 `system-settings`。

#### Scenario: 離線安裝與自啟驗收

- **WHEN** Windows 測試主機離線安裝後重開機並停在登入畫面
- **THEN** 服務自動啟動，授權已啟用時可從區網登入 Web 並看到模擬採集更新

### Requirement: 資料庫中斷後自動恢復

資料庫重新啟動或連線短暫中斷時，SCADA 服務 SHALL 繼續執行並記錄錯誤。資料庫恢復後 SHALL 自動繼續採集、警報判斷、排程、連動與授權檢查，不需重新啟動服務。

#### Scenario: 資料庫短暫中斷

- **WHEN** 資料庫連線中斷數秒後恢復
- **THEN** 服務沒有停止，點位自動繼續採集

### Requirement: 通知區狀態

通知區程式 SHALL 顯示啟動中、運行中或異常，並提供開啟 Web 的入口。提示、選單與啟動、結束的行為依 `tray-icon`。

#### Scenario: 通知區狀態驗收

- **WHEN** 使用者登入 Windows
- **THEN** 通知區顯示服務實際狀態並可開啟 Web

### Requirement: HTTPS 入口與服務權限

內部網路的電腦 SHALL 可直接以 SCADA 提供的 HTTPS 連線，來源限制為核准的內部網段。需要對外提供時適用以下要求：單機部署 SHALL 提供可直接用固定公網 IP 存取的 HTTPS 入口，憑證須涵蓋該 IP。入口 SHALL 限制核准來源，僅提供 Web 資源、明確核准的 API、SignalR 與經授權的 HLS。SCADA 後端、PostgreSQL 及 MediaMTX SHALL 僅在本機接受入口所需連線，設備通訊留在隔離網段。安裝指南 SHALL 說明入口信任邊界、無外網時的本機或區網驗收，以及服務執行帳號的最低所需權限。

#### Scenario: 離線案場網路驗收

- **WHEN** 測試主機斷開外網，並從核准與未核准網段分別嘗試存取
- **THEN** 核准操作席可透過受信任的 HTTPS 入口使用 Web，其他來源被拒，其他主機無法直連後端、資料庫或 MediaMTX，既有採集與告警繼續運作

#### Scenario: 公網入口與內部服務隔離

- **WHEN** 由核准與未核准的外部來源使用固定公網 IP 測試 HTTPS、SignalR 與 HLS，並嘗試直接連向內部端口
- **THEN** 只有核准來源可進入 HTTPS 入口，業務資源仍須個別授權，內部端口無法由公網直連

#### Scenario: 外部入口提供的路徑

- **WHEN** 核准來源經外部入口開啟任一畫面，或請求未列入清單的路徑
- **THEN** 畫面網址及其使用的 API、即時連線與影像都可使用，模擬來源、服務狀態檢查及未列入的路徑被拒，清單不含伺服器已移除的 API

### Requirement: 離線驗證安裝與更新

安裝與更新流程 SHALL 能離線驗證發布者簽章與套件完整性。更新前建立可還原備份，並提供恢復上一版的流程。

#### Scenario: 更新驗證與回復

- **WHEN** 管理員離線驗證遭修改的更新包，或已通過驗證的更新安裝失敗
- **THEN** 前者在套用前遭拒，後者可依回復流程恢復上一版服務與相容資料
