## 1. 規格

- [x] 1.1 縮小範圍為 ③ 的模擬功能，更新 proposal、design、spec，並更新 `add-equipment-point-mapping`、`add-point-signal-inversion` 的預覽敘述
- [x] 1.2 執行 `openspec validate --all --strict`

## 2. 移除 ③ 模擬並改顯示真實讀值（前端）

- [x] 2.1 先寫失敗測試：讀值與無讀值原因的判斷（通訊位址未建立、模組離線、尚未讀到、有讀值含訊號反向）
- [x] 2.2 移除點位表「模擬」欄與模擬元件、模擬值型別與邏輯、相關測試；預覽與設備卡片改用真實讀值
- [x] 2.3 預覽沒有讀值時顯示「無讀值」與原因；設定值沒有預設值
- [x] 2.4 `demoReadings` 改名為 `liveReadings`
- [x] 2.5 在 `web/` 執行 lint、typecheck、test、format:check、build 並確認通過
  - 結果（2026-12-24）：dotnet build 0 警告 0 錯誤；dotnet format 無差異；dotnet test 144 通過、12 略過、0 失敗；web lint、typecheck、format:check、build 通過，vitest 918 通過（117 檔）；api:types 重新產生後 openapi 與 schema.d.ts 無差異；完整 BDD 72 PASS、0 FAIL；openspec validate --all --strict 37 項全數通過。
