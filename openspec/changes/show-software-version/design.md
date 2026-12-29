# Design

## Context

目前後端 `Scada.Server`、圖示程式 `Scada.Tray` 與前端系統設定頁皆未顯示軟體版本（見 `proposal.md`）。`HostController` 的 `GET /api/host-status` 已同時服務網頁的「系統設定 → 主機與授權」與本機 `Scada.Tray` 右鍵選單；而 `add-windows-installer` 也需要明確的版本屬性供 `setup upgrade` 與安裝檔檔名使用。

## Goals / Non-Goals

**Goals:**

- 在 `Directory.Build.props` 建立單一 `<Version>` 預設值，讓所有 .NET 專案共用並可透過 `-p:Version=...` 覆寫。
- 擴充 `GET /api/host-status` 回傳 `version`（由組件 `AssemblyInformationalVersionAttribute` 去除 Git `+commit` 雜湊後取得乾淨的語意化版本字串，若無則退回 `AssemblyVersion`）。
- 讓 `Scada.Tray` 在右鍵選單資訊區顯示版本（服務可用時顯示後端回傳版本，未啟動或無法讀取時顯示自身組件版本），懸停提示維持只顯示狀態。
- 在網頁「系統設定 → 主機與授權」的「伺服器狀態」區塊顯示版本號與就地更新說明。

**Non-Goals:**

- 不實作遠端版本檢查（檢查最新版 API 或連線外部伺服器）。
- 不實作由網頁端上傳或觸發軟體更新（維持透過新版 Windows 安裝檔更新）。
- 不修改現有 `add-system-settings` 已完成任務外的版面結構。

## Decisions

### 1. 版本來源集中於 `Directory.Build.props`

在根目錄 `Directory.Build.props` 設定 `<Version>1.0.0</Version>`（與 `<IncludeSourceRevisionInInformationalVersion>false</IncludeSourceRevisionInInformationalVersion>`，或於讀取時去除 `+...` metadata），使 `Scada.Server` 與 `Scada.Tray` 在未傳參數時一致使用 `1.0.0`，建置與發佈腳本（如 `Publish-WindowsServer.ps1` 或未來的安裝檔建置腳本）只要傳入 `-p:Version=<x.y.z>` 即可同步更新兩者與安裝檔版本。

- 替代方案：寫在 `appsettings.json` 或各自 `.csproj`。前者容易與實際執行檔版本脫鉤，後者容易兩邊版本不一致，因此集中於 `Directory.Build.props`。

### 2. 版本同時由 `GET /api/host-status` 與 `Scada.Tray` 組件中繼資料取得

- **網頁端與運行中圖示**：`HostController.HostStatusView` 新增 `string Version` 欄位，直接沿用現有的 `HostStatus` 政策（`HostController.StatusPolicy`：工程人員或本機直接連線），不額外暴露未授權端點。
- **服務停止／無回應時的圖示**：`TrayMenu.Info(TrayReading, string? trayVersion)` 在 `HostStatus.Version` 缺席時使用 `Scada.Tray` 自身的組件版本，確保服務已停止時右鍵選單仍看得到版本；`TrayMenu.Tooltip(TrayState)` 保持不變，繼續遵守 `tray-icon` 規格「懸停只顯示執行狀態」。

### 3. 前端系統設定頁呈現位置

在 `web/src/features/system-settings/components/SystemSettingsPage.tsx` 的 `伺服器狀態` `<section>` 內，於執行狀態與已執行時間下方顯示軟體版本（例如 `版本 1.0.0`）與簡短提示文字（說明可直接使用新版安裝檔就地更新並保留設定與資料）。這樣不必新增卡片或變更窄版單欄順序，符合既有 HIG 資訊層級。

## Risks / Trade-offs

- [既有測試斷言調整] → `tests/Scada.Tray.Tests/TrayMenuTests.cs` 的 `UnansweredServerShowsOnlyTheState` 與 `LicensedHostShowsAddressesPortAndPoints` 等測試原斷言未含版本行；實作時須同步更新測試以覆蓋「有後端版本」與「無後端回應回退顯示圖示版本」的情境。
- [未整合到 `Publish-WindowsServer.ps1` 參數前預設為固定版本] → 本變更先讓建置支援 `-p:Version` 覆寫，待 `add-windows-installer` 實作安裝檔建置腳本時再串接版本參數。
