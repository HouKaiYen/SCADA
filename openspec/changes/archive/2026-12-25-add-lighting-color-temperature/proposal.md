# Proposal

## Why

照明設備目前只有開關與調光，可調色溫的燈具（DALI DT8 等）沒有專用功能，只能當一般點位。另外調光的寫入值不一定是 0–100（例如 0–255），畫面直接顯示寫入值會出現「255%」。

場景與全層開關原本也在本變更，已改為通用的「連動＋虛擬按鍵＋控制群組」，移到 `add-virtual-buttons`。

## What Changes

- 照明設備新增第四個功能格「④ 色溫」，與調光並列；沒綁位址就沒有色溫，設定也不顯示。
- 色溫的寫入值與色溫（K）一一對應：無段為「寫入值範圍對應色溫範圍」（線性），按鍵為每個檔位一個寫入值與一個色溫。
- 設備卡片與工程區的監控預覽依設定顯示色溫滑桿或按鍵，滑桿顯示 K、實際寫入對應的寫入值。
- 無段調光的畫面改依寫入值範圍換算成 0–100% 顯示，設定欄位標示「最小寫入值（＝0%）」「最大寫入值（＝100%）」。
- 調光也比照色溫：沒綁位址時不顯示調光方式與範圍。

## Capabilities

### New Capabilities
- `lighting-color-temperature`: 照明設備的色溫功能設定、寫入值與色溫的對應、顯示與控制，以及調光百分比換算。

### Modified Capabilities
<!-- 無：照明功能格的規格目前在進行中的 add-equipment-point-mapping，尚未成為主規格 -->

## Impact

- 後端：`EquipmentLighting` 新增色溫欄位與按鍵檔位表、遷移；`EquipmentPointService` 驗證；控制入口檢查無段色溫範圍。
- 前端：`equipment` 的照明功能格（`LightingSlots`、`ColorTempConfigFields`）、`lighting` 的卡片、預覽與換算（`rawToKelvin`、`kelvinToRaw`、`rawToPercent`）。畫面範例已完成，色溫設定目前暫存於瀏覽器，本變更改存後端。
- 範圍外：場景、全層開關（見 `add-virtual-buttons`）。
