## 1. 控制寫入

- [x] 1.1 抽出 `IPointControlWriter`，三種協定各自實作並由 DI 註冊；手動控制的權限檢查只建立一次

## 2. 命名

- [x] 2.1 `ControlConflictQuery`、`OperationLogQuery`、`ScheduleCatalog` 改為 `Reader`，並更新命名表

## 3. 前端大檔

- [x] 3.1 五個大檔按主題拆分，對外匯出不變
- [x] 3.2 ESLint 檢查 `.ts` 檔不超過 400 行，並寫進程式組織說明

## 4. 驗證

- [ ] 4.1 後端、前端與整合測試，以及 `openspec validate --all --strict` 通過
