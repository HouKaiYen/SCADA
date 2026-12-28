# Spec Delta

## Purpose

讓主機使用者從 Windows 右下角圖示與捷徑看出 SCADA 是否正常執行，並以按鈕開啟、啟動、重新啟動或結束，不需 Windows 管理員權限。

## ADDED Requirements

### Requirement: 圖示提示

滑鼠移到圖示上時 SHALL 只顯示 SCADA 目前的執行狀態：正常運行、啟動中、已停止、服務異常，或試用已結束且監控已停止。圖示 SHALL 以顏色與符號同時區分狀態，不只依賴顏色。

#### Scenario: 正常運行

- **WHEN** SCADA 正常執行，使用者把滑鼠移到圖示上
- **THEN** 只顯示「SCADA：正常運行」，不顯示 IP、連接埠或授權

#### Scenario: 試用結束

- **GIVEN** 服務正在執行，試用已結束
- **WHEN** 使用者把滑鼠移到圖示上
- **THEN** 顯示試用已結束與監控已停止，不顯示正常運行

### Requirement: 右鍵選單

右鍵選單上方 SHALL 顯示執行狀態、內網 IP、對外 IP（沒有設定時為「未開放」）、實際使用的連接埠，以及授權點數。已授權時 SHALL 顯示上限、已用與剩餘點數；試用時 SHALL 顯示試用剩餘時間與已用點數。服務沒有回應時 SHALL 只顯示狀態。

選單項目 SHALL 依狀態提供：執行中為「開啟 SCADA」、「重新啟動 SCADA」、「結束 SCADA」；沒有執行時為「啟動 SCADA」。啟動中 SHALL 停用重新啟動與結束。選單 SHALL NOT 提供「系統設定」或「結束通知區程式」。

#### Scenario: 已授權

- **GIVEN** 授權 100 點，已用 80 點
- **WHEN** 使用者在圖示按右鍵
- **THEN** 選單上方顯示已用 80 點、剩 20 點，下方為開啟、重新啟動與結束

#### Scenario: 服務異常停止

- **WHEN** 服務異常停止且沒有恢復
- **THEN** 圖示保留並顯示服務異常，右鍵選單只提供「啟動 SCADA」

### Requirement: 主機詳細資訊的讀取範圍

圖示使用的詳細資訊 SHALL 不需登入即可由主機本機讀取。其他電腦或經外部入口的請求 SHALL 需具工程設定權限的登入，否則拒絕。

#### Scenario: 其他電腦未登入讀取

- **WHEN** 其他電腦或外部入口在未登入時請求主機詳細資訊
- **THEN** 伺服器拒絕，不回傳 IP、連接埠或授權點數

### Requirement: 由圖示重新啟動與結束

選擇重新啟動或結束時 SHALL 顯示確認視窗並說明監控、警報、控制、排程與連動會暫停或停止；確認後執行，不需輸入帳號密碼，也不需 Windows 管理員權限。結束成功後圖示 SHALL 消失。執行失敗時圖示 SHALL 保留並說明原因。結束後服務 SHALL NOT 自動重新啟動，直到有人啟動，或開機自動啟動為開啟時主機重新開機。系統 SHALL 記錄服務由主機停止的時間。

#### Scenario: 結束 SCADA

- **WHEN** 一般 Windows 使用者選「結束 SCADA」並確認
- **THEN** 服務停止、圖示消失，其他電腦無法開啟 SCADA

#### Scenario: 停止失敗

- **WHEN** Windows 拒絕或逾時未完成停止
- **THEN** 圖示保留並說明停止失敗，不顯示已結束

#### Scenario: 其他 Windows 使用者的圖示

- **GIVEN** 兩位 Windows 使用者都登入主機並有圖示
- **WHEN** 其中一位結束 SCADA
- **THEN** 該使用者的圖示消失；另一位的圖示顯示已停止並提供「啟動 SCADA」

### Requirement: 捷徑與圖示出現時機

桌面與開始功能表的「SCADA」捷徑 SHALL 顯示圖示並開啟網頁；SCADA 沒有執行時 SHALL 先啟動，可用後再開啟網頁，不需 Windows 管理員權限。每位登入的 Windows 使用者同時 SHALL 只有一個圖示。登入 Windows 時圖示 SHALL 自動出現；開機自動啟動為關閉且 SCADA 沒有執行時 SHALL NOT 出現。

#### Scenario: 結束後由捷徑啟動

- **GIVEN** SCADA 已結束且圖示已消失
- **WHEN** 使用者開啟桌面的「SCADA」捷徑
- **THEN** 圖示出現並顯示啟動中，服務可用後自動開啟網頁

#### Scenario: 執行中再次開啟捷徑

- **GIVEN** 圖示已存在
- **WHEN** 使用者再次開啟捷徑
- **THEN** 開啟網頁，不出現第二個圖示

#### Scenario: 關閉自動啟動後登入 Windows

- **GIVEN** 開機自動啟動為關閉
- **WHEN** 主機重新開機且使用者登入 Windows
- **THEN** SCADA 沒有執行，圖示不出現
