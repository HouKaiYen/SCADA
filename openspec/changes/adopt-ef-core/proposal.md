# Proposal

## Why

角色、圖控與排程會增加資料表關聯及一般查詢。導入 EF Core 可讓這些模組共用型別化的資料映射與持久化方式。

## What Changes

- 在現有 .NET 10 後端導入 EF Core 10 與 Npgsql PostgreSQL Provider。
- 先以既有 IAccountStore 接入 EF Core，保留登入、首次換密與帳號建立的行為。
- 使用 EF Core 執行後端所有 PostgreSQL 查詢、寫入、交易、初始化與健康檢查。
- 由 EF Core 遷移接管既有 SQL 001 至 005 的所有業務資料表，支援離線新裝和保留資料升級。
- 透過 EF Core 執行 PostgreSQL 表鎖，保留點位額度的交易保證。

## Capabilities

### New Capabilities

### Modified Capabilities

## Impact

影響帳號、授權、點位、設備與綁定、健康檢查、資料庫遷移及 BDD。角色權限、圖控和排程後續沿用 EF Core 資料存取規則。
