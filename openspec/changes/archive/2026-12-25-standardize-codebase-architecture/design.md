# Design

## Context

- 前端：Vite＋React 19＋TypeScript（`strict`），ESLint 只有 `@eslint/js`、`typescript-eslint` 與 `react-hooks` 建議規則，沒有 import 邊界或命名檢查。`web/src` 分 `app/`、`features/`（24 個）、`shared/`（`ui`、`charts`、`floor-plan`、`ordering`、`styles`）。純邏輯模組多已有 Vitest 測試，組件沒有測試。樣式為每個功能一份全域 CSS，顏色寫死。
- `features/io` 實際包含：通訊模組與位址（`ModulePanel`、`AddressPanel`、`AddressPicker`、`bacnet*`、`address-readings`）、設備與點位（`EquipmentStep`、`PointEditor`、各 `*Fields`、`equipment-copy`、`number-decode`、`simulation`）、電表（`meter*`）、設備設定檔（`device-template*`，與 `features/device-files` 重疊）、警報設定（`alarm-target`、`alarm-defaults`）、歷史儲存（`history-sampling`），以及共用資料型別 `io.ts` 與預覽資料 `io-store.ts`。
- 後端：單一 `Scada.Server` 專案，依功能分 `Modules/<Feature>/`，已改用 Controller（`migrate-api-to-controllers`）並有介面規範（`standardize-csharp-object-design`）。EF Core 實體與設定放在各模組的 `*Data.cs`，以靜態 `Configure(ModelBuilder)` 由 `ScadaDbContext` 逐一呼叫；`Database/EquipmentData.cs` 放了屬於模組的實體。測試為 `tests/Scada.ProtocolTests`（主控台程式，`*Scenarios.Run()`）與 `tests/Scada.Tray.Tests`，API 行為由 `web/tests/api/*.mjs` BDD 驗證。
- 規範文件 `docs/development/code-organization.md` 已定後端的功能優先模組化單體與 C# 型別、介面規則，本設計延續而不推翻。
- `add-frontend-data-layer` 會在每個功能加入資料來源與 Query hook，並由其任務 4.1 移除 `Preview*` 命名與示範資料。

## Goals / Non-Goals

**Goals:**
- 任何人依術語表與規範文件，能從畫面上的名稱找到前後端對應的程式位置，新程式只有一個正確的放法。
- 結構與命名規則由 lint、架構測試在 CI 強制，而不是靠審閱記憶。
- 每一步重構都是行為不變、可單獨驗證與提交的移動或改名。

**Non-Goals:**
- 改變畫面、操作、API 路徑、JSON 契約、資料表或欄位名稱。
- 拆分後端為多個組件（class library）或微服務；維持模組化單體。
- 第一階段不重寫組件內部；大型組件拆分、CSS 改寫與組件測試在第二階段，等 `add-frontend-data-layer` 對應模組改接後進行。

## Decisions

### 1. 術語表決定命名

`docs/development/glossary.md` 列出每個領域概念的中文、英文識別字（PascalCase 與 kebab-case）、前端功能資料夾、後端模組，以及不更名的歷史名稱（API 路徑、資料表）。命名一律查表，表中沒有的概念先補表再寫程式。

初稿；2026-12-16 使用者確認的定稿見 `docs/development/glossary.md`（頁面欄位一併改名、Io 前綴型別照表改名、`device-files` 改為 `device-templates`、改名隨各功能搬移進行）：

| 中文 | 識別字 | 前端功能 | 後端模組 | 保留的歷史名稱 |
|---|---|---|---|---|
| 案場、頁面、平面圖 | Site、SitePage、FloorPlan | `site` | `Site`（新） | — |
| 子系統 | Subsystem | `subsystems` | — | — |
| 通訊連線、通訊模組、通訊位址、採集 | Connection、CommunicationModule、Address、Sampling | `communication` | `Acquisition` | `/api/acquisition/*`、`scada_modbus_*` |
| 設備、點位、解碼 | Equipment、Point、Decoding | `equipment` | `Equipment`、`Points` | `scada_devices`、`scada_points` |
| 設備設定檔 | DeviceTemplate | `device-templates`（由 `device-files` 更名） | — | — |
| 警報 | Alarm | `alarms` | `Alarms` | — |
| 歷史儲存 | History | `equipment` | — | — |
| 圖控 | Graphics | `graphics` | `Graphics` | — |
| 攝影機 | Camera | `cameras` | `Graphics`（`CameraStream`） | — |
| 點位總表 | PointBoard | `point-board` | — | — |
| 排程 | Schedule | `schedules` | `EquipmentControl/Schedules` | — |
| 控制目標 | ControlTarget | `control-targets` | — | — |
| 連動 | AutomationRule（後端沿用 Interlock） | `automation` | `EquipmentControl/Interlocks` | `/api/control/interlocks` |
| 控制紀錄、操作紀錄 | ControlHistory、OperationLog | `control-history`、`operation-log` | `EquipmentControl`、`Audit` | `/api/audit` |
| 能源 | Energy | `energy` | `Energy` | — |

後端模組目錄與模組名稱維持現狀（2026-12-16 使用者確認可接受目前的模組架構）：術語表的「後端模組」欄記錄現有名稱，前後端名稱不同時（例如 `communication` 對 `Acquisition`、`automation` 對 `Interlocks`）以術語表對照，後端模組內的新類別沿用該模組既有用詞。

替代方案：
- 前端改用後端現有名稱：`Acquisition`、`Interlock` 與畫面用語（通訊連線、連動）不同，前端組件與畫面對不起來，不採用。
- 後端模組一併依術語表更名：使用者決定不更動後端模組架構。

### 2. 前端：功能資料夾＋公開入口

```
web/src/
  app/                  入口、路由、版型、Provider（只組合，不放業務邏輯）
    pages/              組合多個功能的整頁：建置流程各步驟頁（pages/setup/）、圖控依子系統切換的頁、排程與連動分頁
  features/<feature>/
    components/         React 組件（PascalCase.tsx），樣式與組件同名
    hooks/              use-<name>.ts
    model/              純邏輯、型別與其測試（kebab-case.ts、*.test.ts）
    api/                資料來源與 Query hook（add-frontend-data-layer）
    index.ts            唯一對外入口，只匯出其他功能需要的東西
  shared/
    ui/                 無業務語意的共用組件
    lib/                無業務語意的工具（ordering、axis…）
    styles/             全域樣式與設計變數
    floor-plan/、charts/  跨功能的共用元件群（各自也有 index.ts）
```

- 子資料夾只在有檔案時建立；功能內部再依子功能分層時（例如 `equipment/components/point-editor/`），子資料夾也用 kebab-case。
- 其他功能只能 `import { X } from '@/features/equipment'`；功能內部用相對路徑。`index.ts` 不轉出整個資料夾（不寫 `export *`），以免公開範圍失控與拖慢建置。
- `features/io` 依術語表拆到 `communication`、`equipment`（含點位的警報設定、頁面配置、歷史儲存設定，以及電表的資料定義與 ③ 的電表欄位）、`energy`（能源畫面用的電表預覽）、`device-templates`；設備的電表類型與點位的電表項目是設備資料的一部分，設備示範資料也要用電表項目表，而 `energy` 在設備的上層，所以電表的資料定義隨設備，只有能源畫面用的部分歸 `energy`（2026-12-16 使用者確認）；`io.ts` 的共用型別依所屬概念拆開（例如 `Address` 歸 `communication/model`、`Point` 歸 `equipment/model`），`io-store.ts` 的預覽資料隨型別拆分，留待 `add-frontend-data-layer` 移除。

替代方案：Feature-Sliced Design（六層）。規則最嚴謹，但每個檔案都要判斷層級，維護者需學習方法論；使用者選擇功能資料夾（2026-12-16）。

### 3. 前端：依賴方向

功能分層，只能引用自己這層以下的功能，同層之間不互相引用（需要時把共用部分下移）。

**現況（任務 2.1，madge 8，2026-12-16）**：366 個檔案；檔案層級 4 個循環（`io.ts` ↔ `alarm-target.ts`、`shared/floor-plan` 的 `card-layout.ts` ↔ `types.ts`、`site-floors.ts` ↔ `site-plan.ts`、`BoardTile.tsx` ↔ `use-board-view.ts`）；功能層級 `shared/floor-plan` ↔ `shared/ui` 互相引用，另有 16 個功能連成一個強連通元件（`alarm-location`、`alarms`、`automation`、`communication`、`control-history`、`control-usage`、`energy`、`graphics`、`intercom`、`io`、`lighting`、`point-board`、`schedules`、`site`、`subsystems`、`surveillance`）。原因與解法：

| 原因 | 例 | 解法 |
|---|---|---|
| 組合多功能的整頁放在某個功能裡 | `graphics/PreviewGraphics` 依子系統載入照明、監視、總表、對講；`subsystems/PreviewSubsystems`（①）用 `site`；`setup`、`alarms/AlarmStep` 組合多功能；`automation/ScheduleAutomationTabs` 用 `schedules` | 整頁移到 `app/pages/`（2026-12-16 使用者決定），`setup` 併入 `app/pages/setup/` |
| 共用欄位放在使用者之一 | `point-board/AlarmTargetField`、`PagePlacementFields` 被 ③ 與警報使用 | 警報設定型別、頁面配置移到 `equipment`；`AlarmTargetField` 依賴攝影機選擇，移到 `alarm-location`，由頁面以 props 傳給下層 |
| 排程與連動共用規則目錄 | `schedules` 用 `automation/rule-catalog`、`RuleFields`、`rule-store` | 可控制點位目錄、條件與動作欄位移到新功能 `control-targets`（2026-12-16 使用者決定） |
| 小型東西放錯位置 | `EquipmentStep` 只為 `StatusBadge` 引用 `CommunicationStep`；`site-plan-store` 引用 `graphics` 的示範平面圖；`io/MeterPreview` 引用 `energy`；`StatusMarker` 在 `shared/ui` 卻依賴 `shared/floor-plan` | `StatusBadge` → `shared/ui`、示範平面圖 → `site`、`MeterPreview` → `energy`、`StatusMarker` → `shared/floor-plan`；`board-pages`（子系統頁面清單）→ `site` |
| 上層資訊顯示在下層畫面 | ③ 點位編輯器顯示 `control-usage/point-usage`（被哪些排程、連動使用）與 `control-history/ControlSummary`；② `DeviceImportDialog` 建立設備與電表；`graphics/gallery`（設備與狀態圖例頁）載入對講畫面 | 點位使用情形與控制摘要由頁面以 props 傳入；`DeviceImportDialog` 移到 `device-templates`；圖例頁移到 `app/pages/` |

**定案分層：**

| 層 | 功能 |
|---|---|
| 9 組合 | `app`（含 `app/pages/`） |
| 8 跨功能畫面 | `point-board` |
| 7 紀錄與定位 | `alarm-location`、`control-history`、`control-usage`、`operation-log` |
| 6 畫面 | `lighting`、`surveillance`、`intercom`、`elevator`、`schedules`、`automation`、`device-templates` |
| 5 領域 | `graphics`（看板、版面、標記等核心）、`cameras`（攝影機畫面與串流來源）、`energy`、`control-targets`、`reliability`、`accounts`、`licensing` |
| 4 警報 | `alarms`（警報處理；控制目標的目錄、圖控與點位總表都會引用警報） |
| 3 設備 | `equipment`（含點位的警報設定、頁面配置、歷史儲存設定） |
| 2 案場與通訊 | `site`、`communication` |
| 1 基礎 | `auth`、`subsystems` |
| 0 共用 | `shared/*` |

- 下層組件需要上層的組件或資料時（例如 ③ 點位警報欄位需要 `alarm-location` 的攝影機選擇、③ 點位編輯器的使用情形與控制摘要、② 位址表的「使用情形」需要點位），由 `app/pages/` 組合時以 props 傳入，下層只定義所需的型別。
- 警報單獨一層：控制目標的目錄列出警報群組與點位警報作為連動輸入，必須引用 `alarms`，同層不能互相引用，因此 `alarms` 放在領域層之下（2026-12-16 使用者確認，任務 3.7）。
- 歷史儲存設定是點位設定的一部分，併入 `equipment`，不另設 `history` 功能（術語表同步修正）。
- 實作搬移時若發現表中未列的引用，依同樣原則調整並更新本表與規範。

### 4. 前端：以工具強制

- `eslint-plugin-boundaries`：定義 app／feature／shared 元素與第 3 點的分層，禁止跨功能深層 import 與反向引用。
- `eslint-plugin-import-x`：`no-cycle`、`no-self-import`、`no-useless-path-segments`。
- `eslint-plugin-check-file`：組件檔 PascalCase、其他 kebab-case、資料夾 kebab-case、hook 檔名 `use-*`。
- TypeScript 與 ESLint 命名規則：組件、型別 PascalCase；函式、變數 camelCase；常數物件 camelCase（不用 SCREAMING_CASE，與現行一致）；布林以 `is`／`has`／`can` 開頭只用於新程式，既有名稱不強制。
- `tsconfig.json` 與 Vite 設定 `@/` 對應 `src/`，取代跨資料夾的 `../../`。

- 組件檔以 `max-lines` 限制 300 行；樣式歸屬以 `shared/styles/ownership.test.ts` 檢查：同一名稱只由一個功能定義，三個以上功能使用的放在 `shared/styles`。

替代方案：全面改用 CSS Modules。樣式名稱已有功能前綴，實際跨功能重複只有少數幾處，改寫 60 多個樣式檔的風險高於好處，改以上述檢查防止重複。

替代方案：`eslint-plugin-react` 建議規則。目前版本（7.37.5）只支援到 ESLint 9.7，本專案使用 ESLint 10；其規則多已由 TypeScript 與 `react-hooks` 涵蓋，待支援後再評估。

替代方案：`dependency-cruiser` 單獨檢查依賴。功能足夠，但多一套設定與 CI 步驟；ESLint 外掛可在編輯器即時提示，優先採用，依賴圖產生時可臨時使用 `madge`。

### 5. 前端命名後綴

| 角色 | 後綴 | 例 |
|---|---|---|
| 建置流程或監控的一整頁 | `Page` | `CommunicationPage`（原 `CommunicationStep`） |
| 頁內可展開或分區的區塊 | `Section` | `AddressSection`（原 `AddressPanel`） |
| 獨立編輯一筆資料的表單畫面 | `Editor` | `PointEditor` |
| 表單中的一組欄位 | `Fields` | `DataTypeFields` |
| 彈出視窗 | `Dialog` | `NewEquipmentDialog` |
| 選擇器 | `Picker` | `AddressPicker` |
| 表格、清單 | `Table`、`List` | `ConnectionTable` |

其他（`Card`、`Badge`、`Chart`、`Canvas`、`Tabs`、`Cell`）保留，屬於描述外觀的名詞。`View`、`Panel`、`Step`、`Preview`（非指預覽功能時）不再使用。

### 6. 後端命名與模組結構

| 角色 | 後綴 | 取代 |
|---|---|---|
| HTTP 端點 | `Controller` | — |
| 業務流程 | `Service` | `ApiService`、`Management` |
| 資料存取 | `Store`（需替換時另有 `I<Name>Store`） | `Queries`、`*Data` 中的查詢 |
| 背景服務 | `Worker` | `Monitor`（`AlarmMonitor` → `AlarmWorker`）、`PointSampler` → `SamplingWorker`；同時對外提供服務介面者（例如實作 `IEquipmentControl` 的 `EquipmentControlService`）維持 `Service`（2026-12-16 使用者確認） |
| SignalR | `Hub` | — |
| 模組組合（DI、政策） | `Module` | — |
| 設定 | `Options` | — |
| 協定驅動 | `Driver` | — |

- 領域計算類別以領域名詞命名，不加通用後綴（例如 `ReliabilityCalculation`、`PointDecoder`）；禁止 `Helper`、`Utils`、`Manager`、`ApiService`、`Management`。
- 實體每個型別一個檔案，放在 `<Module>/Data/`，對應設定以 `IEntityTypeConfiguration<T>`（`<Entity>Configuration`）撰寫，`ScadaDbContext` 改用 `ApplyConfigurationsFromAssembly`；`Database/EquipmentData.cs` 的實體移回所屬模組。資料表與欄位對應原樣保留。
- 模組目錄與子目錄沿用現有結構與 `code-organization.md` 既有規則（小型功能扁平、出現獨立子功能時分子目錄），本變更不重組。

替代方案：依技術分 `Controllers/`、`Services/` 資料夾。同一功能散在多處，與既有「功能優先」規範相反，不採用。

### 7. 後端建置與測試標準化

- `Directory.Build.props`：`Nullable`、`ImplicitUsings`、`TreatWarningsAsErrors`、`AnalysisLevel=latest-recommended`、`EnforceCodeStyleInBuild`；既有警告先修正，無法立即修正者以具名規則個別降級並列出原因。
- `Directory.Packages.props` 集中管理套件版本，各專案只寫套件名稱。
- 測試：`tests/Scada.Server.Tests`（xUnit），目錄對應 `Modules/<Feature>`；既有 `*Scenarios` 改寫為 xUnit 測試、需要 PostgreSQL 的情境以環境變數判斷並在 CI 執行；`Scada.Tray.Tests` 同樣改用 xUnit。CI 改為 `dotnet test SCADA.slnx`。
- 架構測試（ArchUnitNET，放在 `tests/Scada.Server.Tests/Architecture`）：Controller 不依賴 `ScadaDbContext`、類別後綴符合第 6 點、`Modules` 以外不放業務類別。原列的「模組只透過公開型別互相引用」不採用：伺服器是單一組件，模組內型別一律 `internal`，無法以存取範圍區分模組的公開與內部型別（實作任務 4.3 時確認）。`Test-CodeOrganization.ps1` 只保留架構測試做不到的檢查（例如 Controller action 的區塊寫法若無法以分析器檢查）。

替代方案：NUnit、MSTest。xUnit 為 .NET 開源專案最常見的選擇，且 ArchUnitNET 有對應整合；NetArchTest 規則表達力較少，不採用。

### 8. 重構方式

- 每次只做一種機械性變更（搬移一個功能、改一組後綴），以 IDE／`git mv` 保留歷史，提交前跑完整檢查。搬移與改內容不放同一筆提交。
- 前端每拆完一個功能就把該功能加入 ESLint 邊界設定，邊界規則逐步收緊；全部完成前未遷移的功能以暫時例外列在設定中，例外清單只能縮小。
- 後端改名完成後以 `dotnet ef migrations add` 驗證模型無差異（產生空的遷移即刪除），證明資料庫結構未變。

## Risks / Trade-offs

- [大量搬移與改名讓進行中的 change 的路徑過時] → 每完成一個功能就更新相關 change 的 design／tasks 路徑；以 `git log --follow` 追歷史。
- [與 `add-frontend-data-layer` 同時進行時衝突] → 本變更第一階段完成前，資料層只做共用部分（`shared/api`、路由、SignalR），各模組改接等該功能搬完。
- [`TreatWarningsAsErrors` 一開就大量失敗] → 先修可自動修正的，其餘個別降級並列在 `Directory.Build.props` 註解，之後逐步移除。
- [分層表與實際需求不符，導致為了合規而硬拆] → 分層表以實際依賴圖為準調整；需要例外時寫明原因並在規範中登記。
- [EF 設定改寫意外改變模型] → 以空遷移驗證，並跑全部 BDD。

## Migration Plan

1. 確認術語表與分層表（使用者確認後才改名）。
2. 前端：工具與別名 → 逐功能搬移、加入邊界 → 命名後綴 → 收緊規則。
3. 後端：建置設定與 xUnit → 架構測試 → 類別後綴與實體檔案。
4. 更新規範文件與受影響的 change。
5. 第二階段任務在各模組改接後執行。

每一步都是獨立提交，回退時還原對應提交即可；沒有資料或部署層面的遷移。
