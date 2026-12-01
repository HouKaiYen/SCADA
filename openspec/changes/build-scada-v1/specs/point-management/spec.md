# Spec Delta

## Purpose

統一管理案場設備、通訊位址與即時資料品質，讓工程人員可以批次維護點位且延續既有圖控與歷史資料。

## ADDED Requirements

### Requirement: 設備分類與採集

系統 SHALL 支援送排風、給排水、安全、電力、消防、照明、對講機、停管、電梯、監視、空調及門禁分類，以及 Modbus TCP、RS-485 Modbus RTU、BACnet/IP 與模擬資料來源。

#### Scenario: 設備分類與採集驗收

- **WHEN** 模擬設備的數值變更或通訊中斷
- **THEN** 點位顯示最新值、時間戳及資料品質，歷史查詢可辨識資料缺口

#### Scenario: 透過 Modbus TCP Gateway 採集下游 RTU 設備

- **WHEN** 多台 RTU 設備透過提供 Modbus TCP 介面的同一台 Gateway 連線
- **THEN** 系統使用共用的主機及連接埠，並依各設備設定的 Unit ID 讀寫各自的點位

#### Scenario: 直連 RS-485 Modbus RTU 匯流排

- **WHEN** 多台設備共用 Windows 的序列埠與串列參數
- **THEN** 系統依各設備的 Unit ID 循序收送請求，並在逾時時記錄受影響點位的通訊品質

### Requirement: 點位編輯與匯入

系統 SHALL 支援 Excel 與 CSV 匯入，以固定點位 ID 更新既有項目，並顯示驗證結果、衝突和受影響的引用。

#### Scenario: 點位編輯與匯入驗收

- **WHEN** 工程人員預覽後發布設備換址
- **THEN** 圖控、警報、排程、連動和歷史沿用原 ID，系統保留異動紀錄
