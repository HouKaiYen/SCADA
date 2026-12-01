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

SCADA SHALL 透過同主機 MediaMTX 讀取內網攝影機或 NVR 的 RTSP 串流，並由 SCADA 的同來源 HTTPS 端點轉發瀏覽器可播放的 HLS。串流播放清單與影像分段均 SHALL 檢查 SCADA 登入及攝影機查看權限。外部操作席依核准的遠端存取設定連線；攝影機及 MediaMTX 連接埠保留於內網及本機回環。

#### Scenario: 經 SCADA 遠端查看內網攝影機

- **WHEN** 已獲授權的操作席無法直接連到攝影機內網，透過核准的 HTTPS 入口開啟事件頁
- **THEN** 頁面可播放 MediaMTX 轉發的 HLS，瀏覽器只向 SCADA 請求串流資源，未登入或無查看權限的請求會被拒絕

#### Scenario: 攝影機事件頁驗收

- **WHEN** 攝影機來源中斷
- **THEN** 頁面顯示影像不可用且警報資訊仍可操作
