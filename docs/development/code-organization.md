# SCADA 程式碼規範

## C# 後端

- Scada.Server 根目錄放 Program.cs 及主機或專案設定。Program.cs 組合服務、啟動流程、中介軟體及路由。
- 業務程式放在 src/Scada.Server/Modules/<Feature>/。小型功能可採扁平目錄，責任增加後再依用途分層。
- HTTP 端點管理路由、狀態碼、Cookie、Claims 及傳輸 DTO。服務管理業務流程。資料存取類別管理參數化 SQL、交易及資料映射。
- 模組內型別使用 internal。跨模組透過具名服務或授權政策，共用元件須有實際跨功能使用者。
- 採檔案範圍命名空間並對應相對目錄。主要型別與檔名一致。緊密相關的小型 DTO 可放在同一契約檔。非同步方法用 Async 後綴，外部 I/O 向下傳遞 CancellationToken。
- 共用遷移入口與編號 SQL 放在 Database/。功能模組以具名入口參與遷移交易。

帳號位於 Modules/Accounts/，包含 AccountsModule、AccountsEndpoints、AccountService 及 PostgresAccountStore。後續離線授權位於 Modules/Licensing/，由授權模組管理驗證流程，透過帳號模組的政策保護入口。

### 明確型別

- 區域變數、using、foreach 及 out 在型別可命名時明確宣告，保留可空性。例如 NpgsqlConnection、Guid[]、Account?。
- 匿名型別及語言要求推斷的情況可使用 var。既有 CI 透過 .editorconfig 與 dotnet format 驗證明確型別。

### 物件導向與介面

- 封裝狀態和不變條件，對外提供具名操作。HTTP、業務流程與資料存取各自負責，以單一職責保持變更範圍清楚。
- 介面由消費端定義，採 I 前綴，只暴露它需要的操作及契約型別。透過建構函式注入，在模組註冊處接上具體實作。
- 帳號儲存以 IAccountStore 隔離 PostgreSQL，主機識別以 IHostIdentity 隔離平台讀取。未來 Modbus、BACnet 與模擬設備以共同的小型驅動契約提供多型。
- 以組合重用行為。介面適用於可替換的外部依賴及測試隔離，小型 DTO 和單一職責類別可直接使用具體型別。

## React 與測試

- 新增功能放在 web/src/features/<feature>/，例如 features/accounts/ 和 features/licensing/。元件、API 呼叫與狀態就近維護。入口保留 web/src/main.tsx。
- 跨模組 BDD 使用 web/tests 及 tests 的既有入口，對應 OpenSpec 情境並使用隔離資料庫。
- CI 檢查目錄、格式與行為。審閱時核對職責與跨模組依賴。
