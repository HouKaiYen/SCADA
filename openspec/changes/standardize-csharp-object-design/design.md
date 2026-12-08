# Design

## Context

目前 Program.cs、Database、Accounts、Licensing 與 Points 都使用 var。AccountService 直接依賴 PostgresAccountStore，授權流程讀取靜態 HostIdentity。既有 CI 以 dotnet format 驗證 .editorconfig，BDD 已涵蓋帳號及離線授權流程。

## Goals / Non-Goals

**Goals**

- 讓區域宣告和建構函式清楚表達依賴與資料型別。
- 使用小而明確的介面隔離外部依賴，保留既有模組化單體。

**Non-Goals**

- 介面範例以既有帳號與授權模組為範圍，設備協定實作由後續變更負責。
- DTO、值型別、封裝內部狀態的類別仍可採具體型別。

## Decisions

- 宣告區域變數、using、foreach 與 out 參數時，能清楚命名型別就寫出型別。例如 NpgsqlConnection、Guid[]、Account?。匿名型別等語言要求推斷的情境可使用 var。顯式型別保留可空性與原本的多載行為。
- 在 .editorconfig 為內建、明顯及其他型別偏好明確宣告，將 IDE0008 設為 CI 可攔截的嚴重度。沿用 dotnet format --verify-no-changes 驗證，另以刻意違反的樣本證明規則確實執行。
- 介面設在使用該依賴的模組內，採 I 前綴，按呼叫方所需能力定義，而非複製實作的全部方法。帳號服務透過 IAccountStore 存取帳號資料，契約以帳號資料型別表示，避免回傳 Npgsql 型別或 PostgreSQL 儲存類別的巢狀型別。
- 離線授權透過 IHostIdentity 取得穩定主機識別，由現有 Windows 與測試平台的識別方式實作。用建構函式注入，並在模組組合處註冊具體實作。點位啟用和授權更新沿用既有資料庫鎖與交易邊界。
- 以封裝保護狀態，將 HTTP、業務流程與外部存取分開。用小介面與組合實作設備驅動的多型。只有在需要替換、跨邊界契約或隔離測試時才引入介面。
- 依現有 Git 規範，型別風格與介面重構可各自驗證及提交。

## Risks / Trade-offs

- 機械轉換可能更動可空性或多載選擇。逐處核對轉換並執行建置與 BDD。
- 過多介面會增加導航與維護成本。審閱時核對每個介面的邊界用途。
