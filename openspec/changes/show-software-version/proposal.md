# Proposal

## Why

現場人員與工程人員需要快速確認目前主機執行的 SCADA 軟體版本，並知道日後透過新版安裝檔即可就地更新而不需重設資料。目前專案沒有統一的軟體版本號設定，Windows 右下角圖示與網頁系統設定頁也未顯示版本與更新提示。

## What Changes

- 統一後端服務（`Scada.Server`）與 Windows 右下角圖示程式（`Scada.Tray`）的軟體版本來源，供編譯、執行期查詢與日後安裝檔打包共用。
- 擴充 `GET /api/host-status` 回傳目前伺服器軟體版本（`version`）。
- Windows 右下角圖示右鍵選單上方資訊區顯示軟體版本；滑鼠懸停提示維持只顯示執行狀態，符合原 `tray-icon` 精簡提示原則。
- SCADA 網頁「系統設定 → 主機與授權」的「伺服器狀態」區塊顯示目前軟體版本，並附加簡短更新說明（提示使用新版安裝檔進行就地更新並保留原有設定與資料）。

## Capabilities

### New Capabilities

- `software-version`: 統一的軟體版本來源、Windows 右下角圖示右鍵選單的版本顯示，以及系統設定頁「伺服器狀態」區塊的版本與更新提示。

### Modified Capabilities

<!-- `system-settings` 與 `tray-icon` 尚在未歸檔的 `add-system-settings` change 中，本變更不以 delta 修改尚未進入 `openspec/specs/` 的能力，而於下方列出與進行中 change 的整合關係。 -->

與其他進行中或已實作未歸檔 change 的關聯：

- `add-system-settings`：延伸 `tray-icon` 右鍵選單資訊區內容（加入軟體版本行；懸停提示不變）與 `system-settings`「伺服器狀態」區塊內容（加入版本號與更新說明）；`TrayMenu` 既有「服務未回應只顯示狀態」測試需配合是否一律顯示自身版本調整。
- `add-windows-installer`：日後實作 `SCADA-Setup-<版本>.exe` 與 `setup upgrade` 版本核對時，沿用本變更建立的統一版本屬性。

## Impact

- 建置設定：`Directory.Build.props` 定義共用的版本屬性，由 `Scada.Server` 與 `Scada.Tray` 繼承。
- 後端：`src/Scada.Server/Modules/SystemHost/HostController.cs` 的 `HostStatusView` 新增 `Version` 欄位，並更新 `web/openapi/scada.json` 與前端型別 `web/src/shared/api/schema.d.ts`。
- 圖示程式：`src/Scada.Tray/TrayMenu.cs` 與 `TrayHealth.cs` 在右鍵選單資訊區顯示版本（優先採用後端回傳版本，服務未啟動或無法讀取時回退顯示圖示程式自身組件版本）。
- 前端：`web/src/features/system-settings` 在「伺服器狀態」區塊顯示軟體版本與就地更新提示。
- 不包含：線上檢查最新版本號、自動下載或從網頁觸發軟體更新（更新仍透過新版安裝檔執行）。
