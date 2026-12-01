# Design

## Context

現有 PostgreSQL 啟動器執行內嵌 SQL 001 至 005，並在同一筆交易初始化帳號。AccountService 透過 IAccountStore 使用 PostgreSQL。點位啟用會在同一筆交易讀取授權上限、鎖定點位表及寫入。

## Goals / Non-Goals

**Goals**

- 對所有業務資料表導入型別化映射，保留現有帳號、設備、點位及授權行為。
- 應用程式的資料庫操作一律經 EF Core 與 PostgreSQL Provider。
- 在空白和已安裝的資料庫上驗證單一遷移管理權。

**Non-Goals**

- 圖控、角色管理和排程功能由各自的 OpenSpec 變更交付。
- PostgreSQL 的額度鎖定、計數與批次回滾維持原有契約。

## Decisions

- 採 EF Core 10 和相容的 Npgsql PostgreSQL Provider。使用受請求範圍管理的 DbContext，沿用現有 PostgreSQL 連線設定。依 C# 規範採明確型別與介面隔離。
- 第一階段以 EF Core 對應現有帳號表，IAccountStore 保留原契約。對齊欄位、唯一性、角色約束及首次密碼變更的條件更新。保留原 SQL 啟動遷移作為資料表唯一的結構管理來源。
- 建立涵蓋帳號、設備分類、設備、點位、點位綁定與離線授權的 EF Core 基準。空白庫由基準建立結構。已安裝的資料庫先驗證實際表、欄位、預設值、約束及舊版本紀錄，再登記基準已套用。遇到不相容狀態時中止並回報。接管前保留可還原備份。接管後以 EF Core 遷移紀錄為準，停止執行 SQL 001 至 005，既有舊紀錄保留供查核。
- 初始化管理員與遷移紀錄的相容性需一併驗證，升級及重啟不重設已換密帳號。部署端仍使用包內的遷移能力離線執行。
- 點位啟用以同一個 DbContext 和 EF Core 交易完成授權讀取、額度計算及更新。透過 EF Core 執行 PostgreSQL 專屬表鎖，保留先授權表、再點位表的順序。授權匯入保留單一資料列的原子更新語意。
- 一般查詢與更新使用 EF Core LINQ 或寫入 API。PostgreSQL 專屬鎖定、原子 upsert 與結構查核所需 SQL 透過 EF Core 執行。資料庫健康檢查透過 EF Core 驗證就緒狀態。

## Risks / Trade-offs

- 遷移版本相符但資料表結構偏離基準時，接管須停止。用已含資料的升級測試及結構不符測試驗證。
- EF Core 的條件更新須維持現有並行語意。驗證重複帳號建立、首次換密競爭和額度並行。
