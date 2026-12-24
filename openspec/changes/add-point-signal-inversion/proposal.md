# Proposal

## Why

常閉接點或反向輸出的位元點位，原始值 0、1 與設備實際的開／關相反。目前「訊號反向」只存在前端點位編輯器與預覽，後端採集、警報、連動、歷史與計算點位都拿到未反向的原始值，真實運轉時結果與畫面不一致。反向應在後端統一處理，下游只面對邏輯值。

## What Changes

- 點位新增「反向」旗標，由後端保存。
- 位元型點位（Modbus 線圈、離散輸入、暫存器位元，BACnet binary）在採集入庫前將 0、1 互換；入庫後的取樣值、歷史、警報判定、連動條件與計算點位來源一律是邏輯值。
- 暫存器位元的計算點位（`RegisterBit` 解碼）於解碼結果套用反向。
- 前端點位編輯器的 `decode.invert` 改為隨點位送到後端保存；預覽（顯示真實讀值）維持以邏輯值顯示。
- 非位元型點位不得設定反向，後端拒絕。
- 寫入控制本次不反向（另案處理）。

## Capabilities

### New Capabilities
- `point-signal-inversion`: 位元型點位的訊號反向設定、採集入庫前的換算，以及下游一律使用邏輯值的行為。

### Modified Capabilities
<!-- 無：現有主規格未涵蓋訊號反向 -->

## Impact

- 後端：`Modules/Points/Data/Point` 新增欄位與 EF 遷移；`SamplingWorker.RecordRawReading` 與計算點位解碼結果套用反向；點位設定 API 接受並回傳旗標。
- 前端：`web/src/features/equipment` 的點位儲存改為同步反向旗標到後端；`logicalBit` 模擬邏輯保留。
- 資料：既有點位預設不反向，行為不變。
- 範圍外：寫入控制反向、非位元型反向。
