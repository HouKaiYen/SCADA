# Spec Delta

## Purpose

讓工程人員在一個頁面查看伺服器狀態與連線網址、重新啟動、設定開機自動啟動、管理授權，以及存檔、還原與備份，不需使用 Windows 服務管理或指令。

## ADDED Requirements

### Requirement: 系統設定頁

工程區 SHALL 提供「系統設定」頁（`/engineering/system`），由頁首進入，分為「主機與授權」、「專案存檔與還原」、「完整備份」三個分頁，預設為「主機與授權」。「主機與授權」SHALL 包含伺服器狀態、開機啟動、連線資訊、授權與試用、最近操作。原「軟體授權」頁的全部內容 SHALL 放在「授權與試用」，頁首 SHALL NOT 另有「軟體授權」入口，原網址 SHALL 轉到系統設定頁。最近操作 SHALL 列出最近 10 筆重新啟動、開機自動啟動變更、再次啟用試用與授權匯入，含時間與操作者。

#### Scenario: 由頁首進入

- **WHEN** 工程人員在頁首選「系統設定」
- **THEN** 同一頁可看到伺服器狀態、開機啟動、連線資訊與授權內容，頁首沒有「軟體授權」

#### Scenario: 開啟舊網址

- **WHEN** 工程人員開啟 `/engineering/license`
- **THEN** 畫面轉到系統設定頁

### Requirement: 專案存檔與還原及完整備份的位置

專案存檔與還原 SHALL 位於系統設定的「專案存檔與還原」分頁（`/engineering/system/versions`），功能依 `config-versions` 規格。完整備份 SHALL 位於「完整備份」分頁（`/engineering/system/backup`）；完整備份尚未提供前 SHALL 標示建置中，說明將包含的內容，並說明與專案存檔的差別。頁首與建置流程 SHALL NOT 另有這兩項的入口。原存檔網址 `/engineering/versions` SHALL 轉到「專案存檔與還原」分頁。切換分頁 SHALL 反映在網址中，重新整理後停在同一分頁。

#### Scenario: 切換分頁

- **WHEN** 工程人員在系統設定按「專案存檔與還原」後重新整理
- **THEN** 仍顯示專案存檔與還原，頁首標示目前在「系統設定」

#### Scenario: 開啟原存檔網址

- **WHEN** 工程人員開啟 `/engineering/versions`
- **THEN** 畫面轉到系統設定的「專案存檔與還原」分頁

#### Scenario: 查看完整備份

- **WHEN** 工程人員按「完整備份」
- **THEN** 畫面標示建置中，並說明專案存檔不含帳號、權限與歷史紀錄

### Requirement: 重新啟動 SCADA

系統設定頁 SHALL 提供「重新啟動 SCADA」，執行前 SHALL 說明監控、警報、控制與排程會暫停並要求確認。重新啟動期間畫面 SHALL 顯示啟動中，並說明過久沒有恢復時到主機查看。恢復後 SHALL 引導重新登入，登入後回到系統設定頁。系統 SHALL 記錄操作者。SCADA 不是以安裝版執行時 SHALL 停用按鈕並說明原因。

#### Scenario: 確認後重新啟動

- **WHEN** 工程人員按「重新啟動 SCADA」並確認
- **THEN** 服務結束後自動再啟動，畫面引導重新登入；登入後回到系統設定頁，最近操作顯示該帳號與時間

#### Scenario: 取消

- **WHEN** 工程人員在確認視窗選取消
- **THEN** 服務持續執行，沒有新增紀錄

#### Scenario: 開發環境

- **WHEN** SCADA 不是以 Windows 服務執行
- **THEN** 重新啟動與開機自動啟動停用，並說明只有安裝版可用

### Requirement: 開機自動啟動開關

系統設定頁 SHALL 可開啟或關閉電腦開機後自動啟動 SCADA，預設 SHALL 為開啟。開啟時不需登入 Windows 就 SHALL 啟動。關閉前 SHALL 說明停電或 Windows 更新重新開機後沒有監控、警報與排程，且網頁無法開啟，並要求確認。變更 SHALL NOT 影響正在執行的 SCADA，並 SHALL 記錄操作者。關閉時，服務異常結束仍 SHALL 自動重新啟動。設定遺失或無法讀取時 SHALL 視為開啟。

#### Scenario: 關閉後重新開機

- **GIVEN** 工程人員已關閉開機自動啟動
- **WHEN** 主機重新開機
- **THEN** SCADA 不執行，直到有人在主機由捷徑啟動

#### Scenario: 開啟時重新開機

- **GIVEN** 開機自動啟動為開啟
- **WHEN** 主機重新開機並停在 Windows 登入畫面
- **THEN** SCADA 自動啟動，其他電腦可開啟網頁

#### Scenario: 關閉後服務異常結束

- **GIVEN** 開機自動啟動為關閉，SCADA 已由人員啟動
- **WHEN** 服務異常結束
- **THEN** 服務自動重新啟動

### Requirement: 連線資訊

系統設定頁 SHALL 分開列出內網與對外網址，並可複製。內網 SHALL 列出主機目前可用的內部 IPv4 位址，不含本機回送與自動配置的位址。對外 SHALL 顯示對外連線設定中的固定 IP；沒有設定時 SHALL 顯示「未開放」。連接埠 SHALL 顯示實際使用的號碼；使用 443 時網址 SHALL 省略連接埠。本頁 SHALL NOT 提供修改 IP 或連接埠。

#### Scenario: 兩張網路卡且未開放對外

- **GIVEN** 主機內部位址為 192.168.1.10 與 10.0.0.5，沒有對外連線設定
- **WHEN** 工程人員查看連線資訊
- **THEN** 內網列出兩個網址，對外顯示「未開放」

#### Scenario: 443 已被占用

- **GIVEN** SCADA 實際使用 8443
- **WHEN** 工程人員查看連線資訊
- **THEN** 連接埠顯示 8443，內網網址為 `https://192.168.1.10:8443`

#### Scenario: 已設定對外連線

- **GIVEN** 對外連線設定的固定 IP 為 203.0.113.10
- **WHEN** 工程人員查看連線資訊
- **THEN** 對外顯示 `https://203.0.113.10`
