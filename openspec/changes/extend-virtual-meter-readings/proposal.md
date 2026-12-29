# Proposal

## Why

案場以虛擬電表把電表分成空調、照明、動力等用途。虛擬電表目前只有功率與累計電量，管理報表也不列出虛擬電表，管理者看不到各用途的功率因數與每月用電。智慧建築評估手冊 2016 年版 6.2.1 與 2024 年版 4.3.1 要求顯示虛功率與功因，2024 年版 4.3.4 鼓勵分項用電的顯示與紀錄。

## What Changes

- 虛擬電表的卡片與歷史趨勢增加虛功率與功率因數，功率因數由總功率與總虛功率計算。
- 虛擬電表依成員的量測值加總，成員卡片隱藏的項目仍計入。
- 管理報表的用電增加虛擬電表用量，與實體電表分開列出。

## Capabilities

### New Capabilities

- `energy-virtual-meters`：補充進行中的 `add-energy-meter-insights` 所建立的虛擬電表能力，增加虛功率與功率因數。

### Modified Capabilities

- `management-reports`：用電用水增加虛擬電表用量。

## Impact

- 資料庫：虛擬電表新增兩個顯示項目欄位。
- API：虛擬電表的 `items` 與歷史的 `measure` 增加 `reactivePower`、`powerFactor`；報表的用電用水增加 `virtualMeters`。
- 前端：虛擬電表卡片、設定、歷史趨勢，以及報表預覽、列印與匯出。
- 相關規格：同步調整 `add-energy-meter-insights` 中虛擬電表只加總兩項的敘述。
