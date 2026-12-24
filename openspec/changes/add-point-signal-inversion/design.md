## Context

- `SamplingWorker` 對原始點位（simulation／modbus／bacnet）以 `RecordRawReading` 原樣寫入 `PointSample`；`PointDecoder` 只處理 `IsCalculated` 點位。
- 後端無任何反向邏輯；前端 `decode.invert`（`equipment/model/equipment.ts`）只用於 `simulation.ts` 的預覽，且前端 IO 功能目前未呼叫後端 API。
- `Point`（`Modules/Points/Data/Point.cs`） 為 record：`(Id, DeviceId, Name, Enabled, IsCalculated)`。

## Goals / Non-Goals

**Goals**
- 後端單一位置換算，入庫即為邏輯值，下游不重複處理。
- 範圍僅位元型；既有點位行為不變。

**Non-Goals**
- 寫入控制反向（另案）。
- 數值型、代碼對應型反向。

## Decisions

1. **旗標放 `Point`**（已與使用者確認）：新增 `Invert bool`，欄位 `invert`，預設 false，EF 遷移。原始與計算點位共用同一旗標。
2. **入庫前換算**（已確認）：`RecordRawReading` 在建立取樣前，若點位 `Invert` 且為位元來源，將 0↔1。值為空或非 0/1 時不換算。
3. **位元來源判定**：Modbus 以綁定區域（coil、discrete input）判定；BACnet 以 binary 物件型別判定；計算點位以 `PointDecodingMode.RegisterBit` 判定。`SamplingWorker` 查詢需帶出 `Invert` 與判定所需資訊。
4. **計算點位**：`PointDecoder.Evaluate` 對 `RegisterBit` 結果在回傳前套用反向；`indeterminate` 不換算。旗標由取樣流程傳入，保持 `PointDecoder` 無資料庫依賴。
5. **驗證**：設定反向時後端檢查點位為位元型，否則回傳錯誤。
6. **API**：旗標隨點位設定儲存；實際端點待實作時對照現有 `PointActivation`／binding 控制器決定，並記入任務。
7. **前端**：點位儲存時一併送出 `invert`；`logicalBit` 與預覽的邏輯值顯示不變。

## Risks / Trade-offs

- 既有取樣歷史不回溯換算；旗標變更後新舊資料語意不同。→ 於 UI 提示，或限制已啟用點位修改時記錄稽核。
- 前端 IO 尚未接後端，同步需先確認既有儲存流程。→ 任務中先做後端與測試，前端串接另列任務並先確認範圍。
- 暫存器位元點位位元來源判定需讀綁定資料，查詢略增。→ 以單次查詢帶出。

## Open Questions

- 已啟用點位變更反向旗標是否允許、是否需稽核（預設：允許並記稽核）。
