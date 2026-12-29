# Tasks

## 1. 統一軟體版本來源與後端 API

- [x] 1.1 在 `Directory.Build.props` 加入共用預設版本（`<Version>1.0.0</Version>`，且資訊版本不含 `+commit` 雜湊或於讀取時規範），並為 `Publish-WindowsServer.ps1` 增加選用 `-Version` 參數以支援建置覆寫；以建置輸出與組件版本檢查確認預設與覆寫皆生效。
- [x] 1.2 在 `HostController.HostStatusView` 新增 `Version` 欄位並更新 `web/openapi/scada.json` 與 `web/src/shared/api/schema.d.ts`；在 `tests/Scada.Server.Tests/SystemHost/HostStatusTests.cs` 驗證本機／工程人員可讀到版本，且非工程人員或外部未登入連線仍被拒。

## 2. Windows 右下角圖示顯示版本

- [x] 2.1 在 `src/Scada.Tray` 的 `HostStatus`、`TrayMenu` 與 `TrayApplication` 加入版本讀取與右鍵選單上方資訊行（運行時優先顯示伺服器版本，停止或無回應時顯示圖示程式自身組件版本；滑鼠懸停提示維持只顯示狀態）；更新 `tests/Scada.Tray.Tests/TrayMenuTests.cs` 涵蓋運行中、試用結束、無回應／已停止與懸停提示測試並通過。

## 3. 系統設定頁顯示版本與更新提示

- [x] 3.1 在 `web/src/features/system-settings` 的 `host-queries.ts` 與 `SystemSettingsPage.tsx` 的「伺服器狀態」區塊顯示目前軟體版本與就地更新說明（提示使用新版安裝檔更新且保留設定與資料），並同步更新 `SystemSettingsPage.test.tsx` 驗證顯示內容與既有重啟流程皆通過。

## 4. 整合與全專案檢查

- [ ] 4.1 執行後端測試（`dotnet test`）、前端測試與 lint／型別檢查（`npm --prefix web test`、`npm --prefix web run lint`、`npm --prefix web run typecheck`）、程式碼組織檢查與 `openspec validate --all --strict`，並於瀏覽器與 Windows 右下角圖示實際確認顯示結果。
