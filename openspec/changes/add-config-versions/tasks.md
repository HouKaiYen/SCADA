# Tasks

## 1. 後端

- [ ] 1.1 新增版本資料表與遷移（名稱、說明、類型 manual／auto、儲存者、時間、結構版號、內容），每表每欄附中文註解。以 `dotnet build SCADA.slnx`、`dotnet format SCADA.slnx --verify-no-changes --no-restore` 驗證。
- [ ] 1.2 各已上後端的模組（案場、通訊、設備點位）提供「匯出目前設定」與「整份取代設定」，取代時保留識別碼。以單元測試與 BDD 驗證匯出後再取代設定不變、識別碼不變。
- [ ] 1.3 實作 `GET`／`POST /api/config/versions`、`DELETE /api/config/versions/{id}` 與 `POST /api/config/restorations`（`{versionId}`）：退回前自動存版本、單一交易、結構版號不符回 409、自動版本只留最近 20 個、僅工程人員、稽核。新增 `web/tests/api/config-versions.mjs`，以 `npm --prefix web run test:bdd` 驗證規格各情境（存版本、名稱空白 400、退回、退回後再退回、退回失敗設定不變、自動版本上限、不相容版本、操作員 403 且資料不變、稽核含成功與拒絕）。

## 2. 前端

- [ ] 2.1 工程區新增版本清單：存版本（名稱、說明）、退回（確認提示與影響說明）、刪除手動版本，自動版本標示類型。退回後各頁重新載入，未送出的輸入先確認再放棄。以 Vitest 驗證，並在瀏覽器驗證規格情境。

## 3. 收尾

- [ ] 3.1 隨各模組改接後端，把該模組納入版本範圍（警報、圖控、排程連動、帳號角色、能源等），並在各自任務中以 BDD 驗證納入後可退回。
- [ ] 3.2 執行 web 的 lint、typecheck、test、format、build、test:bdd 與 `dotnet build SCADA.slnx`、`dotnet test`、`openspec validate --all --strict`，全數通過。
