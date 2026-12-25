# Tasks

## 1. 術語表與規範

- [x] 1.1 撰寫 `docs/development/glossary.md`（design 決策 1 初稿，含保留的歷史名稱），交使用者逐項確認；確認前不進行任何改名。以使用者確認的版本提交。
- [x] 1.2 改寫 `docs/development/code-organization.md`：前端目錄、公開入口、依賴分層、命名後綴（決策 2–5），後端命名、實體檔案、建置與測試（決策 6–7），重構方式（決策 8）；並調整 `add-frontend-data-layer` design 決策 2 的目錄圖為 `features/<x>/api/`。以 `openspec validate --all --strict` 與人工對照決策逐條驗證。

## 2. 前端工具

- [x] 2.1 以 `madge` 產生 `web/src` 依賴圖與循環清單，依實際引用調整決策 3 的分層表並寫入規範；結果附在提交正文。
- [x] 2.2 加入 `@/` 路徑別名（`tsconfig.json`、Vite），把跨功能的 `../../` 改為 `@/features/...`。以 typecheck、lint、test、build 驗證，畫面行為不變。
- [x] 2.3 加入 `eslint-plugin-boundaries`、`eslint-plugin-import-x`、`eslint-plugin-check-file` 與命名規則；未遷移的功能列為暫時例外。以刻意違反的樣本（跨功能深層 import、循環、錯誤檔名）確認 lint 失敗，再移除樣本並確認 `npm --prefix web run lint` 通過。

## 3. 前端功能搬移（每個功能先搬移、再依術語表改名，各一筆提交；搬完即移出例外清單）

- [x] 3.1 共用層：`StatusMarker` 移到 `shared/floor-plan`、`StatusBadge` 移到 `shared/ui`、`ordering` 移到 `shared/lib`，解開 `shared/floor-plan` ↔ `shared/ui` 與 `card-layout.ts` ↔ `types.ts` 循環，各元件群建立 `index.ts`。以 `madge --circular`（shared 無循環）、lint、typecheck、test、build 驗證。
- [x] 3.2 基礎層：`auth`、`subsystems`、`site` 改為 components／hooks／model 結構並建立 `index.ts`；`board-pages` 與示範平面圖移入 `site`，① 頁（`PreviewSubsystems`）移到 `app/pages/setup/`，解開 `site` ↔ `subsystems`、`site` → `graphics` 與 `site-floors.ts` ↔ `site-plan.ts` 循環；改名 `SiteFloor` → `SitePage`、`floors` → `pages`、`floorId` → `pageId`（預覽資料讀取時轉換舊欄位，以 store 測試驗證舊資料可讀）、`SitePlan` → `FloorPlan`（`FloorPlanImage` 不改名，見術語表）、`PreviewSubsystem` → `Subsystem`。以 lint（這三個功能無例外）、typecheck、test、build 與瀏覽器操作 ① 驗證。
- [x] 3.3 拆解 `features/io` 的通訊部分到 `communication`（模組、位址、BACnet、位址原始值），位址表的「使用情形」改由頁面以 props 傳入；`Address` 等型別移到 `communication/model`；改名 `IoAddress` → `Address`、`ModbusModule` → `CommunicationModule`、`IoModule` → `AddressSource`。以 lint、typecheck、test、build 與瀏覽器操作 ② 驗證。
- [x] 3.4 拆解 `features/io` 的設備與點位到 `equipment`（含解碼、模擬、設備複製、圖示、點位警報設定型別、`PagePlacementFields`、歷史儲存設定、電表的資料定義與 ③ 的電表欄位），③ 設備步驟頁移到 `app/pages/setup/`，設備控制（`use-equipment-device`，③ 預覽與圖控共用）放 `equipment/hooks`，控制摘要由使用端傳入，點位編輯器的使用情形（`point-usage`）與控制摘要（`ControlSummary`）改由頁面以 props 傳入，解開 `io.ts` ↔ `alarm-target.ts` 循環；改名 `IoPoint` → `Point`、`Decode` → `Decoding`、`NumberDecode` → `NumberDecoding`、`IoData` 依拆分後的內容命名（`EquipmentData`）。以 lint、typecheck、test、build 與瀏覽器操作 ③ 驗證。
- [x] 3.5 能源畫面用的 `MeterPreview` 歸 `energy`、設備設定檔與 `device-files` 合併為 `device-templates`（含 ② 的 `DeviceImportDialog`）；刪除空的 `features/io`。以 lint、typecheck、test、build 驗證，並在瀏覽器檢查能源與設定檔編輯器。
- [x] 3.6 整頁移到 `app/pages/`：建置流程各步驟頁（`setup` 併入 `app/pages/setup/`，含 ④ `AlarmStep`）、圖控依子系統切換的頁（`PreviewGraphics`）、排程與連動分頁、設備與狀態圖例頁（`graphics/gallery`）；`AlarmTargetField` 移到 `alarm-location`，由頁面以 props 傳給 ③ 點位警報欄位與警報步驟。以 `madge --circular` 檢查功能層級無循環、lint、typecheck、test、build，並在瀏覽器走 ①–⑧ 與各子系統圖控。
- [x] 3.7 可控制點位目錄、條件與動作欄位從 `automation` 移到新功能 `control-targets`，`schedules` 與 `automation` 各自只往下引用；改名 `Catalog` → `ControlTargetCatalog`、`CatalogPoint` → `ControlTarget`。以 lint、typecheck、test、build 與瀏覽器操作排程、連動驗證。
- [x] 3.8 其餘功能（`graphics` 核心、`alarms`、攝影機畫面與串流來源從 `surveillance` 抽出為 `cameras`、`lighting`、`surveillance`、`intercom`、`elevator`、`point-board`、`alarm-location`、紀錄類、`energy`、`reliability`、`accounts`、`licensing`）逐一改為新結構並建立 `index.ts`，解開 `BoardTile.tsx` ↔ `use-board-view.ts` 循環，清空 ESLint 例外清單。以 lint（無例外）、`madge --circular`（無循環）、typecheck、test、build 驗證。
- [x] 3.9 組件依決策 5 改後綴（`*Step` → `*Page`、`*Panel` → `*Section`、移除非預覽用途的 `Preview`，`app/` 的 `Preview*` 除外）；`check-file` 規則改為禁止舊後綴。以 lint、typecheck、test、build 驗證。

## 4. 後端建置與測試

- [x] 4.1 新增 `Directory.Build.props`（Nullable、ImplicitUsings、TreatWarningsAsErrors、AnalysisLevel、EnforceCodeStyleInBuild）與 `Directory.Packages.props`，修正或具名降級既有警告。以 `dotnet build SCADA.slnx` 零警告、`dotnet format --verify-no-changes` 驗證。
- [x] 4.2 建立 `tests/Scada.Server.Tests`（xUnit），把 `Scada.ProtocolTests` 的情境逐一改寫為測試並移除舊專案；`Scada.Tray.Tests` 改用 xUnit；CI 改執行 `dotnet test`（Linux 執行 `Scada.Server.Tests` 並設定 PostgreSQL 連線，Windows 執行 `Scada.Tray.Tests`，通知區程式只能在 Windows 執行），本機以 `dotnet test SCADA.slnx` 執行全部。以測試數量對照（每個原情境都有對應測試）與 `dotnet test` 通過驗證，PostgreSQL 情境在 CI 執行。
- [x] 4.3 新增 ArchUnitNET 架構測試：Controller 不依賴 `ScadaDbContext`、類別後綴、模組外不放業務類別、禁止的後綴；`Test-CodeOrganization.ps1` 移除已涵蓋的檢查。以刻意違反的樣本確認測試失敗，移除後 `dotnet test` 通過。

## 5. 後端命名與結構（每類改名一筆提交）

- [x] 5.1 類別後綴統一（`*ApiService`、`*Management` → `*Service`，`*Queries` → `*Store`，`AlarmMonitor`、`PointSampler` → `*Worker`）並開啟架構測試的後綴規則。以 `dotnet build`、`dotnet test`、`npm --prefix web run test:bdd` 驗證 API 行為不變。
- [x] 5.2 實體每型別一檔並移到 `<Module>/Data/`，設定改為 `IEntityTypeConfiguration<T>`，`ScadaDbContext` 改用 `ApplyConfigurationsFromAssembly`，`Database/EquipmentData.cs` 歸回模組。以 `dotnet ef migrations add` 產生空遷移（驗證後刪除）、`dotnet test`、`test:bdd` 驗證。

## 6. 收尾

- [x] 6.1 更新進行中 change 的 design／tasks 中過時的檔案路徑與類別名稱（以 grep 舊路徑為零驗證），執行 `openspec validate --all --strict`。
- [x] 6.2 執行 web 的 lint、typecheck、test、format、build、test:bdd 與 `dotnet build SCADA.slnx`、`dotnet test SCADA.slnx`、`dotnet format --verify-no-changes`，全數通過；在瀏覽器走一次 ①–⑧ 建置流程與監控各頁確認畫面不變。

## 7. 第二階段（各模組在 add-frontend-data-layer 改接後進行）

- [ ] 7.1 設計變數：在 `shared/styles/tokens.css` 定義顏色、間距、字級、圓角，取代各 CSS 中寫死的值；以 grep 寫死色碼數量歸零（例外列表除外）與瀏覽器比對畫面驗證。（2026-12-25 核對：未做：沒有 `tokens.css`，CSS 仍有大量寫死色碼。）（2026-12-25 進度：程式已完成，`tokens.css` 與自動檢查 `tokens.test.ts` 就位，逐檔代回比對與原樣式值相同；尚待瀏覽器比對畫面。）
- [ ] 7.2 樣式改為 CSS Modules（`<Component>.module.css`），逐功能移除全域 class；以 build 與瀏覽器比對畫面驗證。（2026-12-25 核對：未做：沒有任何 `.module.css`。）
- [ ] 7.3 拆分超過 300 行的組件（`EquipmentStep`、`ScheduleEditor`、`AccountsStep`、`RuleCanvas`、`PointEditor` 等），抽出重複區塊（例如 TCP／RTU 的 `ConnectionForm` 區塊），布林切換行為改為組合式組件；每拆一個組件補 Testing Library 組件測試覆蓋其規格情境。以 test、lint 與瀏覽器驗證。（2026-12-25 核對：未做：仍有多個超過 300 行的組件（最大為 `EquipmentSection`）。）
- [ ] 7.4 ESLint 加入組件行數上限（警告 300 行）與 `react` 建議規則，以 lint 通過驗證。（2026-12-25 核對：未做：ESLint 未設定組件行數上限與 react 建議規則。）

## 8. 降低共用編輯點（2026-12-24 耦合檢視，平行開發時最常衝突的檔案）

- [x] 8.1 後端每個模組提供 `Add<模組>()` 註冊擴充方法（沿用既有 `AddAccounts`、`AddAcquisition` 等做法），`Program.cs` 只保留每模組一行與基礎設施；行為不變。以 `dotnet build SCADA.slnx`、`dotnet test`、完整 BDD 驗證，並以 grep 確認 `Program.cs` 不再有模組內部服務的 `AddScoped`／`AddSingleton`／`AddHostedService`。
- [x] 8.2 稽核對象名稱改由各模組提供：Audit 模組定義使用端小介面（宣告處理的對象種類並批次把識別碼換成名稱），各模組實作並在自己的 `Add<模組>()` 註冊，`AuditTargetNames` 只負責分派；`AuditStore` 對控制稽核的直接查詢改由 EquipmentControl 提供的紀錄來源介面取得。行為不變，以既有單元測試、`audit.mjs` 與完整 BDD 驗證，並以 grep 確認 Audit 模組不再 using 其他業務模組的資料型別。
- [x] 8.3 BDD 自動載入：每個情境檔匯出 `{ name, order, phase, settings, run }`，`bdd.mjs` 依目錄掃描與 `order` 執行，需要特殊伺服器設定或重啟後驗證的以 `settings`／`phase` 宣告；新增情境不必修改 `bdd.mjs`。以完整 BDD 通過且 PASS 數不變驗證。

## Workflow follow-up

- 依賴：任務 1.1 的術語表需使用者確認；第 7 組依 `add-frontend-data-layer` 第 3 組各模組改接進度進行。
- `add-frontend-data-layer` 的模組改接（其第 3 組）在本變更第 3 組對應功能搬完後開始。
