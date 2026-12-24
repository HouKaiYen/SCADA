## 1. 後端資料與換算

- [ ] 1.1 先寫失敗測試：反向位元點位入庫值互換、通訊中斷不換算、未反向維持原值
- [ ] 1.2 `Point`（`Modules/Points/Data/Point.cs`） 新增 `Invert` 旗標與 EF 遷移，既有資料預設 false
- [ ] 1.3 `SamplingWorker` 查詢帶出旗標與位元來源判定；`RecordRawReading` 入庫前換算（Modbus coil／discrete input、BACnet binary）
- [ ] 1.4 `RegisterBit` 解碼結果套用反向，`indeterminate` 不換算，補測試
- [ ] 1.5 設定反向時驗證點位為位元型，非位元型回傳錯誤，補測試

## 2. API 與前端串接

- [ ] 2.1 點位設定 API 接受並回傳 `invert`，變更記稽核
- [ ] 2.2 確認前端 IO 儲存如何同步到後端，決定串接範圍後再實作 `decode.invert` 同步
- [ ] 2.3 前端測試：儲存後重新載入仍為勾選；預覽以真實讀值換算後維持邏輯值

## 3. 驗證

- [ ] 3.1 以測試確認警報規則依邏輯值判定（常閉接點情境）
- [ ] 3.2 執行後端測試、前端測試與建置，記錄結果
