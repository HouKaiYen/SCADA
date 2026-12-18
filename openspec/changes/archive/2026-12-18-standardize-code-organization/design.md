# Design

## Context

Scada.Server 是單一 ASP.NET Core 專案。Program.cs 負責服務啟動，也包含遷移與健康檢查。LocalAccounts.cs 負責註冊 Cookie、授權政策、帳號初始化、HTTP 路由和 SQL。現有帳號 BDD 透過實際 HTTP 與 PostgreSQL 驗證首次換密、重啟及唯讀角色。現有 quality 已執行 C# 格式、Web lint 和 BDD。

## Goals / Non-Goals

**Goals**

- 讓新功能有一致、可搜尋的程式碼與測試位置。
- 以帳號模組驗證分工，讓後續離線授權、點位與警報能沿用相同模式。
- 讓可機械化檢查的結構約定及早在 CI 回報。

**Non-Goals**

- 維持單一部署單元與既有 HTTP、Cookie、角色政策、資料表及遷移契約。系統行為由 build-scada-v1 規格持續管理。
- Web 的規範適用於後續新增功能。本次重構集中在 C# 帳號模組與必要的主機組合調整。

## Decisions

### 後端依功能組織

採功能優先的模組化單體。以資料夾、命名空間及 internal 可見性建立界線，部署仍由 Scada.Server 承擔。現階段拆成多個 class library 會增加專案引用與組裝成本。待模組具有獨立發布或測試隔離需求，再評估抽取。

| 位置 | 職責 |
| --- | --- |
| Scada.Server 根目錄 | Program.cs、專案與主機設定。Program.cs 組合 DI、中介軟體和功能入口。 |
| Modules/Accounts/ | AccountsModule.cs 組合驗證、DI 與政策。AccountsEndpoints.cs 定義路由、HTTP DTO 與回應。AccountService.cs 處理登入驗證、首次換密及帳號建立流程。PostgresAccountStore.cs 集中帳號 SQL 與資料映射。 |
| Database/ | 共同遷移啟動與編號 SQL 資源。由帳號模組提供初始化入口，與既有 migration marker 在同一交易內完成。 |
| Modules/<Feature>/ | 各業務功能的入口、資料與測試對應。未來授權使用 Modules/Licensing/，維持清楚的功能所有權。 |

HTTP 層處理狀態碼、Cookie、Claims 和 HTTP 上下文。服務處理帳號流程與規則。資料存取層負責參數化 SQL、交易與資料映射。模組的內部型別維持 internal，跨模組只透過具名的服務或授權政策，避免直接引用他模組的 SQL 或資料存取實作。出現多個確定使用者時才抽出共用元件。小型模組可先採扁平目錄，依職責成長再加子目錄。

### 命名、Web 與測試

- C# 使用檔案範圍命名空間，名稱對應相對目錄。主型別檔名與型別一致，緊密相關的小型 DTO 可放在同一契約檔。非同步方法使用 Async 後綴，外部 I/O 向下傳遞 CancellationToken。
- React 新功能放在 web/src/features/<feature>/，同一功能的元件、API 呼叫與狀態就近維護。入口保留在 web/src/main.tsx。共用元件須有跨功能用途。跨模組 BDD 繼續由 web/tests 與 tests 中的既有入口整合。
- 在 docs/development/code-organization.md 整理長期規範。沿用 .editorconfig、ESLint、Prettier 及現有 BDD。新增一個在現有 quality 工作中執行的目錄檢查，拒絕新增 Scada.Server 根目錄的業務 C# 檔案，排除建置產物並指出應放的模組位置。職責與跨模組依賴透過審閱檢查。

## Risks / Trade-offs

- 重構可能破壞首次設定、工作階段或既有資料庫啟動。以既有 BDD 驗證 HTTP 結果，並驗證已換密的資料庫重啟後可登入。
- 只移動檔案可能造成責任仍集中。審閱時核對 Program.cs、端點、服務及 SQL 是否各自符合上表。
- 過度分層會使簡單模組難以追蹤。採具體類別和明確責任，出現多個實作或實際隔離需求時再抽介面。
