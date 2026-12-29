## Why

「資料儲存」的數值清單要先勾選、再到清單下方選一種方式套用，看起來像是所有數值只能用同一種設定。使用者需要直接替每個數值各自選擇記錄方式。

## What Changes

- 清單的每一列直接選擇該點位的記錄方式、時間與門檻，不同點位可同時設成不同內容，改完一次儲存。
- 勾選多個點位後才出現「一起設成」，把同一種設定填入勾選的列，仍可再逐列調整。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `point-history-recording`: 設定記錄方式改為每列各自選擇，一次儲存。

## Impact

- 前端：`features/equipment` 的 `PointRecordingSection`、`RecordingFields` 與 `point-recording`。
- 後端、資料表與接口不變。
