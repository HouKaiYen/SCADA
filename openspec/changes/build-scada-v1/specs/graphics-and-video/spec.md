# Spec Delta

## Purpose

讓工程人員以瀏覽器建立對應案場的圖控頁，並讓值班人員在警報發生時快速看到對應點位與攝影機影像。

## ADDED Requirements

### Requirement: Web 圖控編輯

工程人員 SHALL 可建立頁面、上傳背景、拖放與調整點位位置，儲存後顯示點位即時資料。

#### Scenario: Web 圖控編輯驗收

- **WHEN** 工程人員儲存含送風機點位的頁面並重開
- **THEN** 位置與綁定保留，狀態隨模擬來源更新

### Requirement: 攝影機事件頁

事件頁 SHALL 顯示指定警報點、狀態及攝影機影像。

#### Scenario: 攝影機事件頁驗收

- **WHEN** 攝影機來源中斷
- **THEN** 頁面顯示影像不可用且警報資訊仍可操作
