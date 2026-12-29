# Proposal

## Why

前端範例在試用期間快速累積（`web/src` 約 2.6 萬行），結構已不利於日後由人維護：`features/io` 有 76 個檔案、1.6 萬行平放在同一層，混著設備、點位、通訊位址、電表、設定檔與警報規則；24 個功能大多互相 import，`io` 與 `graphics`、`site`、`point-board` 之間有循環依賴，沒有工具把關。命名也各自發展：步驟畫面的後綴有 `Step`／`Panel`／`Editor`／`View`／`Page`，同一概念前後端叫法不同（前端 `communication` 對後端 `Acquisition`），後端業務類別的後綴有 `Service`／`ApiService`／`Management`／`Queries`，`*Data.cs` 實際放的是資料表實體。後端測試是自製的主控台程式，模組邊界只靠一支 PowerShell 腳本檢查。

前端即將依 `add-frontend-data-layer` 逐模組改接後端，現在先把結構與命名整理好，改接的新程式才能直接落在正確位置，不必之後再搬一次（2026-12-16 使用者決定：先整理結構，大組件拆分等資料層接上後再做）。

## What Changes

- 新增中英術語表（`docs/development/glossary.md`）：每個領域概念只有一個英文名稱，前端功能資料夾、後端模組、類別與檔名都照表命名；已公開的 API 路徑與資料表名稱維持不變，術語表註明其歷史名稱。
- 前端改為「功能資料夾＋公開入口」架構：每個功能固定分 `components/`、`hooks/`、`model/`（純邏輯與測試）、`api/`，對外只經由 `index.ts`；功能之間依明定的依賴順序單向引用。拆解 `features/io`，依術語表把檔案歸回所屬功能。
- 前端以 ESLint 規則把關：跨功能深層 import、循環依賴、檔名與匯出命名不符規範時 lint 失敗；加入 `@/` 路徑別名取代多層 `../../`。
- 後端統一類別後綴（`Controller`／`Service`／`Store`／`Worker`／`Hub`／`Module`／`Options`）與實體檔案命名；模組目錄與模組名稱維持現狀（2026-12-16 使用者確認可接受目前的模組架構），HTTP 路徑、JSON 契約與資料表不變。
- 後端建置標準化：`Directory.Build.props`（可空性、警告視為錯誤、.NET 分析器、建置時檢查程式碼風格）與 `Directory.Packages.props` 集中管理套件版本。
- 後端測試改用 xUnit：既有 `Scada.ProtocolTests` 情境轉為 xUnit 測試專案，新增架構測試（ArchUnitNET）檢查模組邊界、命名後綴與 Controller 不直接使用 `DbContext`，取代 `Test-CodeOrganization.ps1` 中可由架構測試涵蓋的檢查；CI 改執行 `dotnet test`。
- 更新 `docs/development/code-organization.md` 為前後端完整規範（目錄、命名、依賴方向、測試位置），並調整 `add-frontend-data-layer` 的目錄設計以符合新結構。
- 第二階段（`add-frontend-data-layer` 各模組改接後）：拆分大型組件（例如 `EquipmentStep.tsx` 838 行）、消除重複區塊、以設計變數（CSS custom properties）取代寫死的顏色、把多個功能共用的樣式集中到共用檔並檢查歸屬、補組件測試。

本變更不改變任何使用者可觀察的行為：畫面、操作、API、資料庫結構皆不變。`app/` 的 `Preview*` 命名與示範資料由 `add-frontend-data-layer` 任務 4.1 移除，本變更不重複處理。

## Capabilities

### New Capabilities

（無，純重構與工具設定，`.openspec.yaml` 設定 `skip_specs: true`。）

### Modified Capabilities

（無）

## Impact

- 前端：`web/src/` 全部功能目錄的檔案位置與 import 路徑；`eslint.config.js`、`tsconfig.json`、`vite.config`（路徑別名）；新增開發依賴 `eslint-plugin-boundaries`、`eslint-plugin-import-x`、`eslint-plugin-check-file`（僅開發時使用，不隨部署散布）。
- 後端：`src/Scada.Server/Modules/**` 的檔名與類別名（模組目錄與命名空間不變，實體檔案移入模組內的 `Data/` 子資料夾除外）；新增 `Directory.Build.props`、`Directory.Packages.props`；測試專案改為 xUnit 並新增架構測試；`.github/workflows/quality.yml` 改執行 `dotnet test`；`tests/Test-CodeOrganization.ps1` 只保留架構測試無法涵蓋的檢查。
- 規格與文件：`docs/development/code-organization.md`、新增 `docs/development/glossary.md`；`add-frontend-data-layer` 的 design 決策 2 改用新目錄結構。
- 進行中的 change：其 design／tasks 中提到的檔案路徑在重構後過時，於本變更任務中一併更新為新路徑。
