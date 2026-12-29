## ADDED Requirements

### Requirement: 即時分析更新間隔

即時分析 SHALL 每 1 秒重新讀取各表目前值；分頁在背景時 MAY 暫停。

#### Scenario: 停留在即時分析

- **WHEN** 使用者停留在即時分析 1 秒
- **THEN** 系統重新讀取一次目前值

### Requirement: 趨勢視窗依儲存週期更新

電表與水表的趨勢視窗 SHALL 依本次顯示量測點位中最短的歷史儲存週期重新讀取歷史；歷史趨勢回應 SHALL 以 `refreshSec` 提供此秒數。使用者暫停即時更新時 SHALL 不重新讀取。

#### Scenario: 案場預設 900 秒

- **WHEN** 案場預設儲存週期為 900 秒且點位未自訂，使用者開啟趨勢視窗
- **THEN** 回應的 `refreshSec` 為 900，視窗每 900 秒重讀一次

#### Scenario: 點位自訂較短週期

- **WHEN** 顯示中的某一點位自訂儲存週期 30 秒
- **THEN** 視窗每 30 秒重讀一次
