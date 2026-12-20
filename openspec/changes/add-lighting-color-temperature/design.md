## Context

照明功能格現有 ① 開關控制、② 狀態顯示、③ 調光（`EquipmentLighting`）。畫面範例已加上 ④ 色溫，設定暫存於瀏覽器的設備額外欄位（`equipment-extras-store`）。

## Decisions

1. **色溫是獨立功能格**，結構與調光相近，但多了「寫入值 ↔ 色溫」的對應：無段存 `min`、`max`（寫入值）與 `kelvinMin`、`kelvinMax`；按鍵每檔存 `value`、`name`、`kelvin`。理由：閘道器常用 0–100、0–255 或 mired 表示色溫，不能假設寫入值就是 K。
2. **調光也以寫入值範圍換算百分比**，畫面一律顯示 %，不再顯示原始寫入值。
3. **資料表**：`scada_equipment_lighting` 新增 `color_temp_mode`、`color_temp_point_id`、`color_temp_min`、`color_temp_max`、`color_temp_kelvin_min`、`color_temp_kelvin_max`；按鍵檔位另存 `scada_equipment_color_temp_steps`（設備、順序、名稱、寫入值、色溫）。每表每欄中文註解。
4. **舊的瀏覽器設定**：範例期間的色溫設定若沒有 K 對應，視為「寫入值＝色溫」轉換；改存後端時由前端一次搬移後清除。

## Risks / Trade-offs

- [與 `add-equipment-point-mapping` 同時修改照明功能格] → 色溫獨立欄位與元件，不改既有調光欄位語意。
- [範例期間設定只存瀏覽器] → 串接後端時提示重新確認色溫設定。
