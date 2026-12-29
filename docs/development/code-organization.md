# SCADA 程式碼規範

本文件規定前後端程式碼放在哪裡、如何命名、彼此如何依賴，以及以哪些工具檢查。相關文件：

- [術語表](./glossary.md)：每個領域概念的英文名稱與前後端對照。命名一律先查術語表。
- [後端介面](./api-contracts.md)：HTTP API、即時推送的契約。

## 共通原則

- 一個概念只有一個名稱，前端、後端、測試與文件用同一個詞；表中沒有的概念先補術語表再寫程式。
- 程式依「功能」放置，而不是依技術類型（不設全站共用的 `components/`、`Controllers/` 資料夾）。
- 共用程式只放真正跨功能、且沒有業務語意的東西；只有一個功能使用時留在該功能內。
- 結構與命名規則盡量由工具檢查，審閱時只需確認職責是否放對。

## 前端（`web/src`）

### 目錄結構

```
web/src/
  main.tsx              入口
  app/                  路由、工作區版型、Provider；只組合各功能，不放業務邏輯
    pages/              組合多個功能的整頁（建置流程各步驟頁在 pages/setup/）
  features/<feature>/   一個領域功能，資料夾名稱取自術語表（kebab-case）
    components/         React 組件與其樣式
    hooks/              該功能的 React hook
    model/              純邏輯、型別、常數與其單元測試（不 import React）
    api/                資料來源介面、API 呼叫與 Query hook
    index.ts            唯一對外入口
  shared/
    ui/                 無業務語意的共用組件（按鈕列、提示框、狀態徽記；讀取中、讀取失敗、衝突提示、頂端錯誤清單與欄位錯誤，欄位以 data-error-path 標示）
    lib/                無業務語意的工具函式
    date-fields/        日期、月份與時間欄位（月曆採用 react-day-picker）；不直接使用瀏覽器內建欄位
    realtime/           即時連線：單一 SignalR 連線與自動重連、連線狀態提示、圖控頁面訂閱與讀值合併（只採用較新版本）
    styles/             全站樣式與設計變數
    api/                呼叫後端的共用程式：client.ts（帶登入 Cookie、401 導向登入）、errors.ts（400／401／403／409／連線錯誤分類與欄位路徑）、query-client.ts（只重試連線錯誤）；schema.d.ts 由 npm run api:types 依 web/openapi/scada.json 產生，不手動修改
    charts/、floor-plan/  跨功能使用的元件群，各自有 index.ts
```

- 子資料夾只在有檔案時建立。功能內部再依子功能分組時，在 `components/` 之下用 kebab-case 子資料夾（例如 `equipment/components/point-editor/`）。
- 測試與被測檔案放在一起（`site-pages.ts` 與 `site-pages.test.ts`）。跨模組的 API BDD 放在 `web/tests/api/`，由 `npm --prefix web run test:bdd` 執行。
- BDD 情境自動載入：新增情境只要在 `web/tests/api/` 新增檔案並 `export const scenario = { name, order, phase?, settings?, run(ctx) }`，不必修改 `bdd.mjs`。`order` 同一階段由小到大執行（現有值間隔 10）；`phase` 為 `main`（預設）或 `afterRestart`（全部跑完後再重啟一次）；`settings` 為該情境需要的伺服器環境變數。沒有這行匯出的檔案是輔助或獨立腳本，不會被載入。完整契約見 `web/tests/api/bdd.mjs` 檔頭。

### 公開入口與依賴方向

- 其他功能只能從 `index.ts` 引用：`import { SitePage } from '@/features/site'`。不得引用其他功能的內部檔案（例如 `@/features/site/model/site-pages`）。
- 功能內部用相對路徑；跨資料夾用 `@/` 別名，不寫兩層以上的 `../../`。
- `index.ts` 逐項具名匯出其他功能需要的東西，不寫 `export *`。
- 不得有循環依賴，包含只有 `import type` 的型別循環。
- 功能分層，只能引用自己這層以下的功能；同層之間不互相引用，需要共用時把共用部分移到較低的層。

| 層 | 功能 |
|---|---|
| 9 組合 | `app`（含 `app/pages/`） |
| 8 跨功能畫面 | `point-board`、`reports` |
| 7 紀錄與定位 | `alarm-location`、`control-history`、`control-usage`、`operation-log` |
| 6 畫面 | `lighting`、`surveillance`、`intercom`、`elevator`、`schedules`、`automation`、`device-templates`、`point-table` |
| 5 領域 | `graphics`（看板、版面、標記等核心）、`cameras`（攝影機畫面與串流來源）、`energy`、`control-targets`、`reliability`、`accounts`、`licensing` |
| 4 警報 | `alarms`（警報處理；控制目標的目錄、圖控與點位總表都會引用警報） |
| 3 設備 | `equipment`（含點位的警報設定、頁面配置、歷史儲存設定） |
| 2 案場與通訊 | `site`、`communication`、`record-export`（各紀錄頁共用的匯出） |
| 1 基礎 | `auth`、`subsystems` |
| 0 共用 | `shared/*` |

新增功能時在此表與 `web/eslint.config.js` 的 `featureLayers` 登記所屬的層。

- 組合多個功能的整頁（建置流程步驟頁、依子系統切換的圖控頁、排程與連動分頁）放在 `app/pages/`，不放在任何一個功能裡。
- 下層組件需要上層的組件或資料時，下層只定義所需的 props 型別，由 `app/pages/` 組合時傳入。例如 ③ 點位警報欄位需要 `alarm-location` 的攝影機選擇、② 位址表的「使用情形」需要點位資料。

### 命名

| 對象 | 形式 | 例 |
|---|---|---|
| 功能與一般資料夾 | kebab-case | `point-board`、`device-templates` |
| 組件檔 | PascalCase，與組件同名 | `AddressPicker.tsx` |
| 其他 TypeScript 檔 | kebab-case | `address-readings.ts` |
| hook 檔與函式 | `use-` 開頭的檔名、`use` 開頭的函式 | `use-plan-src.ts`、`usePlanSrc` |
| 型別、組件 | PascalCase | `CommunicationModule` |
| 函式、變數、常數物件 | camelCase | `conversionTable`、`byteOrders` |
| 布林 | `is`／`has`／`can`／`should` 開頭（新程式） | `isOnline` |

組件後綴依角色選用：

| 角色 | 後綴 | 例 |
|---|---|---|
| 建置流程或監控的一整頁 | `Page` | `CommunicationPage` |
| 頁內可展開或分區的區塊 | `Section` | `AddressSection` |
| 獨立編輯一筆資料的畫面 | `Editor` | `PointEditor` |
| 表單中的一組欄位 | `Fields` | `DataTypeFields` |
| 彈出視窗 | `Dialog` | `NewEquipmentDialog` |
| 選擇器 | `Picker` | `AddressPicker` |
| 表格、清單 | `Table`、`List` | `ConnectionTable` |

描述外觀的名詞（`Card`、`Badge`、`Chart`、`Canvas`、`Tabs`、`Cell`）可直接使用。不使用 `View`、`Panel`、`Step`；`Preview` 只用於「畫面預覽」功能本身，示範資料以 `demo` 命名。

### 組件與狀態

- 組件只處理畫面與互動，計算與規則放在 `model/` 的純函式並寫單元測試。
- 組件檔不超過 300 行、其他 `.ts` 檔不超過 400 行，由 ESLint 檢查（測試與產生的 `schema.d.ts` 除外）。超過時按主題拆分，例如連動的規則圖、表單、排列各一檔；不按「型別、預設值、驗證、轉換」分檔。
- 伺服器資料經 `api/` 的 Query hook 取得，組件不直接呼叫 `fetch` 或存取 `localStorage`；編輯中的草稿放組件狀態。
- 有修訂號的設定頁使用 `shared/lib` 的 `useRevisionDraft`：儲存途中又修改會保留為未儲存，他人已更新時改顯示最新內容。不要在各頁自己管理草稿、儲存中與衝突處理。
- 多步驟的流程（重連後補齊、排隊儲存、逐秒試算）放在該功能的 `hooks/`，組件只取結果顯示。
- `app/pages/` 只組合各功能；某個領域的規則或讀寫放回該功能。
- 以組合取代布林切換：同一組件因 `isX` 走兩套行為時，拆成共用的小組件與兩個具體組件。

## 後端（`src/Scada.Server`）

### 模組結構

- `Scada.Server` 根目錄放 `Program.cs` 及主機或專案設定。`Program.cs` 組合服務、啟動流程、中介軟體及路由。
- 業務程式放在 `Modules/<Module>/`，模組名稱維持現有名稱（與前端名稱的對照見術語表）。小型功能可採扁平目錄；模組內出現具有獨立用途的業務功能時，使用具業務名稱的子目錄並同步調整命名空間，例如 `Accounts/Roles`、`EquipmentControl/Schedules`、`EquipmentControl/Interlocks`。共用命令契約、派送與稽核留在設備控制模組。
- 模組根目錄只放 `*Module`、Controller 與其他模組要用的型別；只有模組自己使用的檔案達四個以上時，收進依業務用途命名的子資料夾。同一資料夾最多直接放 15 個檔案（`Data/` 除外），單一檔案最多 400 行；超過時依業務用途分到子目錄，或依讀取、填寫規則、存檔等職責分檔。由 `tests/Test-CodeOrganization.ps1` 檢查。
- 模組內型別使用 `internal`。共用元件須有實際跨功能使用者。
- 模組分成六層，上層可使用下層，下層不可使用上層，同層不可互相使用（A 用 B 時，B 不可直接或間接用 A）：

  | 層 | 模組 |
  |---|---|
  | 6 流程與彙整 | Sampling、DataImport、CommunicationStatus、Screens、Reports、ConfigVersions、HistoryRetention、SystemHost |
  | 5 業務功能 | Alarms、EquipmentControl、Energy、Graphics、Cameras、PointTrends、Reliability |
  | 4 案場與設備 | Site、Equipment |
  | 3 通訊 | Communication（共用）、Communication/Modbus、Communication/Bacnet（每個協定各為一個模組） |
  | 2 點位 | Points（點位、解碼、讀值紀錄）、Realtime（即時推送，可使用 Points） |
  | 1 共用基礎 | Accounts、Audit、EditLocks、Licensing |

- 其他模組只使用模組最上層的型別與資料表類別（`Data/`），子資料夾內的其他型別只供模組自己使用。只屬於單一功能的 Controller 跟著功能放；約 10 個檔案以內的小模組不必分資料夾。
- 下層需要上層配合時，由下層定義小型介面、上層實作並註冊，並維持在同一筆交易內。放錯層的型別移到使用者共同的下層；不複製程式，也不以字串代替型別。
- 分層由 `ModuleLayerTests` 檢查，新增模組須在 `ModuleLayers` 指定層級。檢查同時看編譯後的型別與原始碼的 `using`，因此只用到常數的引用也算。
- 採檔案範圍命名空間並對應相對目錄；例外：`Data/` 的實體與設定沿用所屬模組的命名空間（不加 `.Data`），呼叫端不需另外引用。主要型別與檔名一致，緊密相關的小型 DTO 可放在同一契約檔。非同步方法用 `Async` 後綴，外部 I/O 向下傳遞 `CancellationToken`。
- 共用遷移入口與編號 SQL 放在 `Database/`。功能模組以具名入口參與遷移交易。

帳號位於 `Modules/Accounts/`，包含 `AccountsModule`、`AccountController`、`AccountService` 及 `EfAccountStore`。離線授權位於 `Modules/Licensing/`，由授權模組管理驗證流程，透過帳號模組的政策保護入口。

### 類別命名

| 角色 | 後綴 | 職責 |
|---|---|---|
| HTTP 端點 | `Controller` | 路由、繫結、授權政策、狀態碼、Cookie、結果轉譯；名稱用單數並與同組的 `Service`、`Reader` 相同，例如 `AlarmGroupController`、`AlarmGroupService` |
| 業務流程 | `Service` | 驗證規則、流程、交易邊界；只查資料時用 `Reader` |
| 資料存取 | `Store`（需替換時另有 `I<Name>Store`） | 儲存與讀取資料；只讀取時用 `Reader` |
| 唯讀查詢 | `Reader` | 讀出資料供 Controller 或其他程式使用，不寫入；不用 `Query`、`Catalog`。領域名詞的對照表維持原名，例如 `SubsystemCatalog`、`VirtualTargets` |
| 送出寫入 | `Writer` | 把命令寫入設備，例如 `ModbusControlWriter` |
| 移除資料 | `Remover` | 刪除資料並處理連帶影響，例如 `AlarmRuleRemover` |
| 填寫檢查 | `Rules`、`Validator` | `Rules` 為不查資料庫的規則；`Validator` 檢查整份設定或需要對照其他資料 |
| 請求與回應 | `Contracts` | 同一組端點的多個輸入、輸出型別放在同一個檔案 |
| 請求管線 | `Middleware`、`Attribute`、`Filter` | 依 ASP.NET Core 慣例；`Attribute` 為標示在端點上的設定 |
| 背景服務 | `Worker` | `BackgroundService` 的週期工作；同時對外提供服務介面者維持 `Service`（例如 `EquipmentControlService`） |
| SignalR | `Hub` | 連線與訂閱入口 |
| 模組組合 | `Module` | DI 註冊、授權政策 |
| 設定 | `Options` | 繫結 `appsettings` 的設定類別 |
| 協定驅動 | `Driver` | Modbus、BACnet 等通訊 |

- 除非必要不拆類別：同一個資源以一個 Controller 加一個 Service 為原則。有兩個以上的地方使用、合併後約超過 300 行，或背景工作、中介程式、SignalR 與介面替換等框架需要時才拆；只有一處使用且很短的併回使用它的檔案。
- 不需要查資料庫的判斷要能單獨測試：只有一處使用時寫成該類別的 `internal static` 方法；多處使用或較長時才獨立成類別，檢查填寫內容用 `Rules`，依輸入算出狀態用 `Evaluation` 或領域名詞。
- 同一條規則或對照只寫一次，多個模組共用時放在擁有它的模組最上層，例如 `Points/AlarmLevels`、`Site/SubsystemCatalog`。
- 檔名與裡面的主要型別相同；實作其他模組介面的類別沿用介面名稱，例如 `CameraAuditTargetNames` 實作 `IAuditTargetNameSource`。
- 檔名由 `tests/Test-CodeOrganization.ps1` 檢查，須是檔內某個最上層型別的名稱。另可使用介面去掉 `I` 的名稱（`ServiceHost.cs` 放 `IServiceHost` 與其實作）、partial 類別的「型別.用途」及 `*Contracts`。訂規則前的合併檔列在該腳本的 `$groupedFiles`，只減不增。
- 命名空間對應資料夾、型別用 PascalCase、介面加 `I`，由 `.editorconfig` 設定，違反時建置失敗。
- 領域計算類別以領域名詞命名，不加通用後綴，例如 `ReliabilityCalculation`、`PointDecoder`。
- 設備控制以 `IPointControlWriter` 送出命令，每種協定各自實作並在模組註冊；新增協定時不修改 `EquipmentControlService`。
- 不使用 `Helper`、`Utils`、`Manager`、`ApiService`、`Management`、`Queries` 等含義不明或與上表重疊的後綴。

### 資料存取與實體

- EF Core 實體一個型別一個檔案，放在模組內的 `Data/` 子資料夾；對應設定寫成 `IEntityTypeConfiguration<T>`（`<Entity>Configuration`），`ScadaDbContext` 以 `ApplyConfigurationsFromAssembly` 載入。`Data/` 不放查詢、存檔或刪除的程式；實體名稱避免以 `Configuration` 結尾，以免和對應設定混淆。
- 資料表與欄位名稱明確對應（`snake_case`），改名類別或屬性不得改變資料表結構；以 `dotnet ef migrations add` 確認模型無差異。
- Controller 不直接使用 `ScadaDbContext`，經由 Service 或 Store 存取資料。

### HTTP API 架構

公開 HTTP Controller action 一律使用 `{ ... }` 區塊。只有轉呼叫服務時，直接回傳服務的結果即可。私有方法與屬性仍可使用 `=>`。

```csharp
[HttpGet]
public Task<IResult> ListAsync(CancellationToken cancellationToken)
{
    return graphics.ListAsync(cancellationToken).ToHttpAsync();
}
```

- 模組端點使用屬性路由，Controller 放在功能模組內。以 `GraphicsController` 為例，內部類別加上 `[Controller]`，由 `Api/ScadaControllers.cs` 註冊的探索機制載入。主機以 `MapControllers()` 統一映射模組路由。部署探針 `GET /api/health` 與 SPA fallback 維持主機基礎設施的映射。
- Controller 宣告 HTTP 方法、路徑、路由／查詢／JSON 繫結及授權政策，傳遞取消權杖，並負責 Cookie、回應標頭和結果轉譯。JSON 沿用 camelCase。格式錯誤回傳空白 400，非支援的請求媒體類型回傳 415。這些既有端點應保留目前的錯誤內文及狀態碼。
- 請求與回應使用傳輸 DTO 或明確投影，資料庫實體不作為公開回應模型。模組服務透過建構函式注入，執行業務驗證及資料操作，回傳資料或操作結果，Controller 將結果轉成 HTTP 回應，可參考 `AlarmController`。
- 新增設備控制、排程或連動時，在對應模組新增 Controller 與服務。查看、控制、排程編輯及發布依各自的授權政策。排程和連動透過共用設備控制服務執行，沿用命令回饋與稽核。
- 新增或修改 API 時，在 `web/tests/api/` 驗證 URL、方法、JSON 與錯誤契約，並用無權限帳號驗證拒絕後的資料或設備狀態；契約內容記錄在 [後端介面](./api-contracts.md)。

### 明確型別

- 區域變數、`using`、`foreach` 及 `out` 在型別可命名時明確宣告，保留可空性，例如 `NpgsqlConnection`、`Guid[]`、`Account?`。
- 匿名型別及語言要求推斷的情況可使用 `var`。

### 物件導向與介面

- 封裝狀態和不變條件，對外提供具名操作。HTTP、業務流程與資料存取各自負責，以單一職責保持變更範圍清楚。
- 介面由消費端定義，採 `I` 前綴，只暴露它需要的操作及契約型別。透過建構函式注入，在模組註冊處接上具體實作。
- 帳號儲存以 `IAccountStore` 隔離 PostgreSQL，主機識別以 `IHostIdentity` 隔離平台讀取。Modbus、BACnet 與模擬設備以共同的小型驅動契約提供多型。
- 以組合重用行為。介面適用於可替換的外部依賴及測試隔離，小型 DTO 和單一職責類別可直接使用具體型別。
- Controller 可注入同模組的具體服務，例如 `AccountController` 使用 `AccountService`，由後者透過 `IAccountStore` 隔離儲存。具備 Web、排程與連動等跨模組呼叫端時，由呼叫端共同需要的行為定義小型控制契約。

### 建置與測試

- 共同建置設定放在儲存庫根目錄的 `Directory.Build.props`：可空性、隱含 using、警告視為錯誤、.NET 分析器（`latest-recommended`）、建置時檢查程式碼風格。個別降級的分析規則須寫明原因。
- 套件版本集中在 `Directory.Packages.props`，各專案只寫套件名稱。
- 單元與整合測試使用 xUnit，放在 `tests/Scada.Server.Tests/`，目錄對應 `Modules/<Module>`；需要 PostgreSQL 的測試以環境變數判斷是否執行，CI 一律執行。
- 架構測試（ArchUnitNET）放在 `tests/Scada.Server.Tests/Architecture/`，檢查 Controller 不依賴 `ScadaDbContext`、業務類別只在 `Modules/` 內、根命名空間沒有型別、Controller／Hub／背景服務 `Worker` 後綴（對外提供服務介面者以明確清單豁免）、禁止的後綴，以及模組分層與對外入口。
- PowerShell、SQL 與部署驗證放在儲存庫根目錄的 `tests/`。

## 重構方式

- 每筆提交只做一種機械性變更：搬移一個功能、改一組名稱或後綴。搬移與修改內容不放在同一筆。
- 以 `git mv` 搬移以保留歷史；改名後執行完整檢查，畫面與 API 行為不得改變。
- 搬移或改名後，同步更新進行中 OpenSpec change 內提到的路徑與名稱。

## 回歸檢查

| 範圍 | 指令 |
|---|---|
| 前端 | `npm --prefix web run lint`、`typecheck`、`test`、`format:check`、`build` |
| API 行為 | `npm --prefix web run test:bdd`（需專用 PostgreSQL 測試資料庫，使用與 CI 相同的 `ConnectionStrings__Scada` 與 `PG*` 設定） |
| API 行為（本機平行） | `npm --prefix web run test:bdd:parallel -- 6`（連線變數同上；分組各用 `{資料庫}_shard{編號}`，全部通過後刪除。依賴其他情境的情境要標 `needs`） |
| 後端 | `dotnet build SCADA.slnx`、`dotnet format SCADA.slnx --verify-no-changes --no-restore`、測試（見導入狀態） |
| 規格 | `openspec validate --all --strict` |

## 導入狀態

本規範依 OpenSpec change `standardize-codebase-architecture` 逐步導入。導入完成前，既有程式可能尚未符合，新程式一律照本規範撰寫。

| 規則 | 目前的檢查方式 | 由工具強制的時機 |
|---|---|---|
| 前端分層表 | 已依任務 2.1 的依賴圖定案 | 搬移時發現未列的引用，依同樣原則調整本表 |
| `@/` 路徑別名 | 已導入（`tsconfig.json` 的 `paths`，Vite 以 `resolve.tsconfigPaths` 沿用） | 已由 ESLint 禁止跨功能相對路徑與 `../../` |
| 公開入口、分層 | `npm --prefix web run lint`（`eslint-plugin-boundaries`）；功能、共用元件群與 `app`／`main.tsx` 都只能經 `index.ts` 引用（`app` 直接載入 `shared/styles` 例外）；禁止 `export *` | 已導入（任務 3.8 清空暫時例外，審查後收緊 `app`） |
| `model/` 不含 React | lint（`features/*/model` 不得引用 `react`、`react-dom`，型別可用 `import type`）；hook 放 `hooks/use-*` | 已導入（審查後加入） |
| 循環依賴 | 執行期循環由 lint（`import-x/no-cycle`）檢查；只有 `import type` 的型別循環以 `npm --prefix web run check:cycles`（madge）檢查，CI 執行；目前皆為零 | 已導入（任務 3.1–3.8 解開，審查後加入 CI） |
| 檔名、資料夾名、識別字命名 | lint（`eslint-plugin-check-file`、`@typescript-eslint/naming-convention`），全部檔案適用、無例外 | 已導入；任務 3.9 加入禁止舊組件後綴 |
| 前端功能結構與術語表改名 | 審閱 | 已完成（任務 3.1–3.9） |
| 後端建置設定 | `Directory.Build.props`（警告視為錯誤、分析器 `latest-recommended`、建置時檢查程式碼風格）、`Directory.Packages.props`；`dotnet format` 檢查程式碼風格與明確型別 | 已導入（任務 4.1）；EF Core 遷移檔以 `.editorconfig` 的 `generated_code` 排除 |
| 後端 xUnit 測試 | 本機 `dotnet test SCADA.slnx`；CI 在 Linux 執行 `tests/Scada.Server.Tests`（含 PostgreSQL 情境），在 Windows 執行 `tests/Scada.Tray.Tests` | 已導入（任務 4.2）；PostgreSQL 情境需設定 `SCADA_INTERLOCK_TEST_CONNECTION`、`SCADA_SITE_TEST_CONNECTION` 並指向專用測試資料庫，本機未設定時略過，CI 未設定時失敗 |
| 後端架構規則 | 架構測試（ArchUnitNET，`tests/Scada.Server.Tests/Architecture`）：Controller 不直接用 `ScadaDbContext`、業務類別只在 `Modules/`、根命名空間無型別、Controller／Hub 後綴；背景服務 `Worker` 後綴、禁止的後綴；模組分層與對外入口；`pwsh -File tests/Test-CodeOrganization.ps1` 檢查根目錄只放 `Program.cs` 與 Controller action 區塊寫法 | 已導入（任務 4.3、5.1） |
| 後端實體檔案 | 審閱；資料表對應不變以空遷移驗證 | 已完成（任務 5.2） |
| 設計變數、共用樣式（`shared/styles/common.css`）、組件檔 300 行上限與組件測試 | — | 第二階段（任務 7.x） |
