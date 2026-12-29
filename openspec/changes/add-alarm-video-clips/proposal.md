## Why

平時的監視錄影由錄影主機（NVR）負責，SCADA 不做連續錄影。使用者 2026-12-27 要求保留日後讓警報自動錄一小段影像的能力，方便事後查看發生當下的情況。

**狀態：延後。** 先保留規格，使用者決定開始後才實作。

## What Changes

- 警報發生時，可依設定保存照得到警報位置的攝影機影像片段。
- 警報歷史可直接播放該警報的影像片段。
- 影像片段有自己的保存天數與容量上限。

## Capabilities

### New Capabilities

- `alarm-video-clips`: 警報觸發的短片錄製、查看與保存。

### Modified Capabilities

無。

## Impact

- 後端：`Modules/Cameras`、`Modules/Alarms`、`Modules/HistoryRetention`；使用既有的 MediaMTX。
- 前端：警報設定、警報歷史與「資料儲存」步驟。
- 影像檔案佔用磁碟空間，完整備份是否包含影像須在實作前決定。
