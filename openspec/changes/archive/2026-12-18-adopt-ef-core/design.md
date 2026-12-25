# Design

## Context

開發期間曾以內嵌 SQL 001 至 005 初始化 PostgreSQL。產品目前尚未部署，首次安裝從空白 PostgreSQL 資料庫開始。AccountService 透過 IAccountStore 存取帳號。點位啟用會在同一筆交易讀取授權上限、鎖定點位表及寫入。

## Goals / Non-Goals

**Goals**

- 對所有業務資料表導入型別化映射，保留現有帳號、設備、點位及授權行為。
- 應用程式的資料庫操作一律經 EF Core 與 PostgreSQL Provider。
- 在空白 PostgreSQL 驗證 EF Core 離線初始化和重啟。

**Non-Goals**

- 圖控、角色管理和排程功能由各自的 OpenSpec 變更交付。
- PostgreSQL 的額度鎖定、計數與批次回滾維持原有契約。

## Decisions

- 採 EF Core 10 和相容的 Npgsql PostgreSQL Provider。使用受請求範圍管理的 DbContext，沿用現有 PostgreSQL 連線設定。依 C# 規範採明確型別與介面隔離。
- 帳號表保留 IAccountStore 原契約、欄位、唯一性、角色約束及首次密碼變更的條件更新。
- 包內的 EF Core 基準遷移離線建立帳號、設備分類、設備、點位、點位綁定與離線授權資料表，並插入初始資料。重啟沿用 EF Core 遷移紀錄及已儲存的管理員密碼。
- 點位啟用以同一個 DbContext 和 EF Core 交易完成授權讀取、額度計算及更新。透過 EF Core 執行 PostgreSQL 專屬表鎖，保留先授權表、再點位表的順序。授權匯入保留單一資料列的原子更新語意。
- 一般查詢與更新使用 EF Core LINQ 或寫入 API。PostgreSQL 專屬鎖定與原子 upsert 透過 EF Core 執行。資料庫健康檢查透過 EF Core 驗證就緒狀態。

## Risks / Trade-offs

- EF Core 的條件更新須維持現有並行語意。驗證重複帳號建立、首次換密競爭和額度並行。
