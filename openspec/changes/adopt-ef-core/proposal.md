# Proposal

## Why

角色、圖控與排程會增加資料表關聯及一般查詢。導入 EF Core 可讓這些模組共用型別化的資料映射與持久化方式。

## What Changes

- 在現有 .NET 10 後端導入 EF Core 10 與 Npgsql PostgreSQL Provider。
- 先以既有 IAccountStore 接入 EF Core，保留登入、首次換密與帳號建立的行為。
- 規劃 SQL 遷移到 EF Core 遷移的接管基準，驗證新裝及已有資料的升級。
- 保留點位額度所需的鎖定 SQL，規範混用 EF Core 與 Npgsql 時的交易邊界。

## Capabilities

### New Capabilities

### Modified Capabilities

## Impact

影響帳號持久化、後端組合、資料庫遷移及 BDD。角色權限、圖控和排程後續可沿用新資料存取基礎。
