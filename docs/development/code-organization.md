# SCADA 程式碼規範

## C# 後端

- Scada.Server 根目錄放 Program.cs 及主機或專案設定。Program.cs 組合服務、啟動流程、中介軟體及路由。
- 業務程式放在 src/Scada.Server/Modules/<Feature>/。小型功能可採扁平目錄，責任增加後再依用途分層。
- 模組內出現具有獨立用途的業務功能時，使用具業務名稱的子目錄，並同步調整命名空間。角色管理放在 `Accounts/Roles`，排程與設備連動分別放在 `EquipmentControl/Schedules` 和 `EquipmentControl/Interlocks`。共用命令契約、派送與稽核留在設備控制模組。
- HTTP 端點管理路由、狀態碼、Cookie、Claims 及傳輸 DTO。服務管理業務流程。資料存取類別管理參數化 SQL、交易及資料映射。
- 模組內型別使用 internal。跨模組透過具名服務或授權政策，共用元件須有實際跨功能使用者。
- 採檔案範圍命名空間並對應相對目錄。主要型別與檔名一致。緊密相關的小型 DTO 可放在同一契約檔。非同步方法用 Async 後綴，外部 I/O 向下傳遞 CancellationToken。
- 共用遷移入口與編號 SQL 放在 Database/。功能模組以具名入口參與遷移交易。

帳號位於 `Modules/Accounts/`，包含 `AccountsModule`、`AccountsController`、`AccountService` 及 `EfAccountStore`。離線授權位於 `Modules/Licensing/`，由授權模組管理驗證流程，透過帳號模組的政策保護入口。

### HTTP API 架構

公開 HTTP Controller action 一律使用 `{ ... }` 區塊。只有轉呼叫服務時，直接回傳服務的結果即可。私有方法與屬性仍可使用 `=>`。執行 `pwsh -File tests/Test-CodeOrganization.ps1` 可檢查這項規則。

```csharp
[HttpGet]
public Task<IResult> ListAsync(CancellationToken cancellationToken)
{
    return graphics.ListAsync(cancellationToken).ToHttpAsync();
}
```

- 模組端點使用屬性路由，Controller 放在功能模組內。以 `GraphicsController` 為例，內部類別加上 `[Controller]`，由 `Api/ScadaControllers.cs` 註冊的探索機制載入。主機以 `MapControllers()` 統一映射模組路由。部署探針 `GET /api/health` 與 SPA fallback 維持主機基礎設施的映射。
- Controller 宣告 HTTP 方法、路徑、路由／查詢／JSON 繫結及授權政策，傳遞取消權杖，並負責 Cookie、回應標頭和結果轉譯。JSON 沿用 camelCase。格式錯誤回傳空白 400，非支援的請求媒體類型回傳 415。這些既有端點應保留目前的錯誤內文及狀態碼。
- 請求與回應使用傳輸 DTO 或明確投影。模組服務透過建構函式注入，執行業務驗證及資料操作，回傳資料或操作結果。Controller 將結果轉成 HTTP 回應，可參考 `AlarmsController` 與 `AlarmApiService`。
- 新增設備控制、排程或連動時，在對應模組新增 Controller 與服務。查看、控制、排程編輯及發布依各自的授權政策。排程和連動透過共用設備控制服務執行，沿用命令回饋與稽核。新增或修改 API 時，在 `web/tests/api/` 驗證 URL、方法、JSON 與錯誤契約，並用無權限帳號驗證拒絕後的資料或設備狀態。

回歸檢查可用 `dotnet build SCADA.slnx`、`dotnet format SCADA.slnx --verify-no-changes --no-restore`、`npm --prefix web run lint`、`npm --prefix web run typecheck` 及 `npm --prefix web run test:bdd`。BDD 需要專用的 PostgreSQL 測試資料庫，使用與 CI 相同的 `ConnectionStrings__Scada` 和 `PG*` 連線設定。

首版設備控制介面為 `POST /api/points/{pointId}/control`，JSON 請求提供數值 `value`。以 `EquipmentControl:Points:{pointId}:Writable` 啟用模擬點位。管理員仍須列在點位的 `ManualRoles`。其他角色須取得以設備 ID 為資源的 `manual-control` 授權，並由點位 `ManualActions` 唯一對應請求值與動作，例如 `start` 對應 1、`stop` 對應 0。無對應或對應不唯一時回傳 403。

`FeedbackPointId` 可指定同設備的回饋點，省略時讀取命令點。`FeedbackTimeoutMs` 預設為 1000。`EquipmentControl:Devices:{deviceId}:Priority` 可設定 `Interlock`、`Manual`、`Schedule` 的順序。API 分別回傳寫入結果與回饋狀態，衝突落選為 409。

排程目前從主機的 `EquipmentControl:Schedules:{scheduleId}` 設定，包含 `Enabled`、`PointId`、`Value`、`FirstAt`、`Weekly` 及 `Holidays`。`FirstAt` 格式為 `yyyy-MM-ddTHH:mm:ss±HH:mm`，每週排程沿用同一固定偏移，假日以該偏移下的日期 `yyyy-MM-dd` 指定。每次排程在 PostgreSQL 以排程 ID 與執行時間唯一識別。服務啟動前錯過的排程記為 `missed`，假日例外記為 `holiday`，送入控制服務的排程可用命令 ID 查到設備回饋。排程 ID 應穩定對應同一排程，建立新的排程時使用新 ID。

一般設備連動以 `GET /api/control/interlocks/{id}` 讀取，以 `PUT` 建立、修改或停用。沿用管理員與工程人員的設定權限。建立送 `revision: 0`，更新需提交目前的 `revision`。規則包含 `enabled` 與 `definition`，後者包含 `matchAll`、`conditions` 和 `actions`。條件使用 `pointId`、`comparison` 和 `value`，動作使用 `pointId` 和 `value`。有效資料使條件成立時觸發，持續成立或資料暫缺時保留去重狀態。儲存新版本會重新判斷新規則，若新版本啟用且條件已成立就觸發。每個動作各自經共用控制服務執行與稽核。

`GET /api/audit?limit=50` 提供管理員查詢，按時間由新到舊排列，單次最多 200 筆。回應整合已標記 HTTP 操作的狀態碼，以及控制命令的來源與設備回饋。HTTP 稽核只取操作代碼、登入身分、固定或 GUID 對象、時間及結果。資料庫寫入失敗時記錄服務錯誤。新增點位改綁與備份還原入口時，需一併接上稽核並驗證成功及拒絕情境。

### 明確型別

- 區域變數、using、foreach 及 out 在型別可命名時明確宣告，保留可空性。例如 NpgsqlConnection、Guid[]、Account?。
- 匿名型別及語言要求推斷的情況可使用 var。既有 CI 透過 .editorconfig 與 dotnet format 驗證明確型別。

### 物件導向與介面

- 封裝狀態和不變條件，對外提供具名操作。HTTP、業務流程與資料存取各自負責，以單一職責保持變更範圍清楚。
- 介面由消費端定義，採 I 前綴，只暴露它需要的操作及契約型別。透過建構函式注入，在模組註冊處接上具體實作。
- 帳號儲存以 IAccountStore 隔離 PostgreSQL，主機識別以 IHostIdentity 隔離平台讀取。未來 Modbus、BACnet 與模擬設備以共同的小型驅動契約提供多型。
- 以組合重用行為。介面適用於可替換的外部依賴及測試隔離，小型 DTO 和單一職責類別可直接使用具體型別。
- Controller 可注入同模組的具體服務，例如 `AccountsController` 使用 `AccountService`，由後者透過 `IAccountStore` 隔離儲存。具備 Web、排程與連動等跨模組呼叫端時，由呼叫端共同需要的行為定義小型控制契約。裝置協定、模擬實作及測試替身在各自的邊界替換。

## React 與測試

- 新增功能放在 web/src/features/<feature>/，例如 features/accounts/ 和 features/licensing/。元件、API 呼叫與狀態就近維護。入口保留 web/src/main.tsx。
- `web/src/app/` 組合路由、工作區版型與首頁。圖例展示與平面圖互動放在 `web/src/features/graphics/gallery/`，案場子系統資料與設定放在 `web/src/features/subsystems/`。案場樓層清單、子系統樓層配置規則及其保存放在 `web/src/features/site/`，供子系統配置、圖控與設備點位共用。共用圖示、狀態徽記及全站樣式放在 `web/src/shared/`。
- API BDD 放在 `web/tests/api/`，從 `npm --prefix web run test:bdd` 執行跨模組情境並使用隔離資料庫。PowerShell、SQL 與 .NET 驗證仍使用儲存庫根目錄的 `tests/`。
- CI 檢查目錄、格式與行為。審閱時核對職責與跨模組依賴。
