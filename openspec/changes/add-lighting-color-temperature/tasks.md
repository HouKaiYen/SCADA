## 1. 後端

- [x] 1.1 先寫失敗的 BDD：色溫無段與按鍵可儲存讀回；寫入值範圍錯誤、檔位數與重複值、與開關或調光同點位、非同設備點位、非照明設備皆被拒（擴充 `web/tests/api/lighting-functions.mjs`）。
- [x] 1.2 EF Core 遷移與實體：色溫欄位與 `scada_equipment_color_temp_steps`，中文註解與檢查約束。
- [x] 1.3 `EquipmentPointService` 驗證與儲存色溫；OpenAPI 與前端型別重新產生。
- [x] 1.4 控制入口對無段色溫超出寫入值範圍的值拒絕且不送出，補 BDD。

## 2. 前端

- [x] 2.1 色溫設定改存後端（`point-mapping` 的 `lightingToBody`／`lightingFromBody`），移除瀏覽器暫存；舊設定搬移一次。單元測試。
- [x] 2.2 確認範例已有的 `ColorTempConfigFields`、卡片與預覽的色溫、`rawToPercent` 調光換算符合規格，補缺的測試。

## 3. 驗證

- [x] 3.1 瀏覽器實測：無段與按鍵色溫的設定、卡片與預覽顯示、0–255 調光顯示百分比。
- [ ] 3.2 對照每條情境確認有測試；`openspec validate --all --strict`、web 的 lint、typecheck、test、format:check、build、test:bdd 與 `dotnet build SCADA.slnx` 全數通過。
