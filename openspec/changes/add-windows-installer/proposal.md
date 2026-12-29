## Why

現有部署方式要由熟悉 PowerShell 的人員準備 PostgreSQL、環境變數、憑證與服務註冊，現場人員無法自行完成。需要一個可離線執行的安裝檔，安裝時只問絕對必要的項目，其餘使用預設值或進系統後再設定。

## What Changes

- 新增單一安裝檔 `SCADA-Setup-<版本>.exe`，內含 SCADA、.NET 執行環境、PostgreSQL 與影像轉發程式，不需要網際網路，也不需要另外安裝其他軟體。
- 安裝時只詢問安裝位置、管理員帳號與密碼。資料庫、資料庫密碼、影像轉發密碼、金鑰資料夾與加密連線憑證自動建立；完成後顯示資料庫連線資料供安裝人員保存。
- 其他電腦以 HTTPS 連線。安裝時自動產生案場專用的憑證，並提供可在其他電腦安裝的憑證檔與說明。
- 影像轉發程式改由 SCADA 服務啟動與監看，不需另外註冊服務或工作排程。
- 以新版安裝檔執行即為更新：先備份資料庫與程式，更新失敗時恢復前一版。
- 解除安裝時詢問資料去留，預設保留；選擇刪除須再次確認。
- 以安裝檔取代 `Install-WindowsOfflineScada.ps1`、`Prepare-WindowsOfflineInstall.ps1`、`Register-ScadaService.ps1` 與 `New-WindowsOfflineBundle.ps1`。固定公網 IP 使用的 Caddy 範本保留，維持選用。

## Capabilities

### New Capabilities

- `windows-installer`: 離線安裝、更新與解除安裝流程，以及安裝時自動建立的資料庫、憑證、設定與服務。

### Modified Capabilities

- `scada-role-permissions`: 以安裝檔安裝時，初始的工程人員帳號由安裝人員設定，不再固定為 `admin`。

`windows-deployment` 與 `access-and-licensing` 仍在進行中的 `build-scada-v1`，已同步補充：內部網路可直接使用 SCADA 的 HTTPS；`admin`／`admin` 只用於直接初始化資料庫。

## Impact

- 伺服器：新增 `setup` 子命令、安裝設定檔來源、影像轉發程式的啟動與監看。
- 建置端：新增 Inno Setup 腳本與建置腳本，需要 Inno Setup 6.7.3、PostgreSQL 18.6 與 MediaMTX 1.21.4 的官方發行檔，並核對雜湊。
- 第三方授權：網頁套件的授權清單改由建置時自動產生，避免手動清單漏列。
- 不包含：含歷史與帳號的完整備份與換機還原（`build-scada-v1` 6.2、6.4）、購買程式碼簽章憑證、公網入口自動設定。
