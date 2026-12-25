# Tasks

## 1. 後端

- [x] 1.1 新增版本資料表與遷移（名稱、說明、類型 manual／auto、儲存者、時間、結構版號、內容），每表每欄附中文註解。以 `dotnet build SCADA.slnx`、`dotnet format SCADA.slnx --verify-no-changes --no-restore` 驗證。
- [x] 1.2 以資料表為單位匯出目前設定與整份取代，涵蓋全部已上後端的工程設定，取代時保留識別碼；每張資料表都要歸入「納入」或「不納入」並由單元測試檢查。以單元測試與 BDD 驗證匯出後再取代設定不變、識別碼不變。
- [x] 1.3 實作 `GET`／`POST /api/config/versions`、`DELETE /api/config/versions/{id}` 與 `POST /api/config/restorations`（`{versionId}`）：退回前自動存版本、單一交易、結構版號不符回 409、自動版本只留最近 20 個、僅工程人員、稽核。新增 `web/tests/api/config-versions.mjs`，以 `npm --prefix web run test:bdd` 驗證規格各情境（存版本、名稱空白 400、退回、退回後再退回、退回失敗設定不變、自動版本上限、不相容版本、操作員 403 且資料不變、稽核含成功與拒絕）。
- [x] 1.4 專案檔：`GET /api/config/versions/{id}/file` 下載版本與平面圖、`POST /api/config/version-imports` 匯入成版本；版本用到的平面圖保留到版本刪除。擴充 `config-versions.mjs` 驗證換主機後匯入並退回內容相同、損壞／被改過／不相容的檔案整份拒絕、操作員 403 與稽核。
- [x] 1.5 軟體更新後仍可匯入與退回舊的專案檔與版本：缺少的新設定用預設值，含有未知設定時才拒絕。擴充 `config-versions.mjs` 驗證兩種情形。

## 2. 前端

- [x] 2.1 工程區新增版本清單：存版本（名稱、說明）、退回（確認提示與影響說明）、刪除手動版本，自動版本標示類型。退回後各頁重新載入，未送出的輸入先確認再放棄。以 Vitest 驗證，並在瀏覽器驗證規格情境。
  - 完成（2026-12-25 瀏覽器驗收）：存版本、刪除設備後退回，設備恢復並自動存下退回前的版本；確認視窗說明影響；切換頁面前提醒未儲存的修改。空清單也顯示搬到另一台電腦的步驟。

## 3. 收尾

- [x] 3.1 與使用者確認：帳號、密碼與角色權限都不隨版本退回（2026-12-25 定案）。
- [x] 3.2 執行 web 的 lint、typecheck、test、format、build、test:bdd 與 `dotnet build SCADA.slnx`、`dotnet test`、`openspec validate --all --strict`，全數通過。（2026-12-25 於 3ffa7c5 全數通過：前端 1362、情境 280、伺服器 426。）
