# Spec Delta

## Purpose

讓現場人員以單一安裝檔在沒有網際網路的 Windows 主機完成 SCADA 的安裝、更新與解除安裝，不需手動執行腳本、設定環境變數或另外安裝資料庫。

## ADDED Requirements

### Requirement: 單一離線安裝檔

安裝檔 SHALL 包含執行 SCADA 所需的全部元件，並 SHALL 能在沒有網際網路、未安裝 .NET、PostgreSQL 或 PowerShell 7 的 64 位元 Windows 10、Windows 11 與 Windows Server 2019 以上版本執行。元件的授權全文 SHALL 一併安裝。

#### Scenario: 乾淨主機離線安裝

- **GIVEN** 沒有網際網路且未安裝相關軟體的 Windows 主機
- **WHEN** 安裝人員執行安裝檔並完成安裝
- **THEN** SCADA 可在該主機的瀏覽器開啟並以安裝時設定的管理員登入

#### Scenario: 主機已有其他 PostgreSQL

- **GIVEN** 主機已有其他軟體使用的 PostgreSQL
- **WHEN** 安裝 SCADA
- **THEN** SCADA 使用自己的資料庫服務、資料夾與連線埠，既有的 PostgreSQL 不受影響

### Requirement: 只詢問必要項目

安裝過程 SHALL 只要求輸入安裝位置、管理員帳號與管理員密碼。密碼 SHALL 輸入兩次並符合系統的密碼規則；不符合時 SHALL 在該頁一次列出全部原因且不繼續。安裝完成後 SHALL NOT 存在使用預設密碼的帳號。

#### Scenario: 管理員資料不符合規則

- **WHEN** 安裝人員輸入空白帳號，且兩次密碼不同
- **THEN** 同一頁列出兩個原因，修正前不能進入下一步

#### Scenario: 預設密碼不可登入

- **WHEN** 安裝完成後以 `admin`／`admin` 登入
- **THEN** 登入被拒

### Requirement: 自動建立資料庫與秘密

安裝 SHALL 自動建立只接受本機連線的資料庫，並為每次安裝產生不同的資料庫密碼、影像轉發密碼與金鑰。完成畫面 SHALL 顯示資料庫的位址、連線埠、名稱、帳號與密碼，並可複製。含密碼的設定 SHALL 只有系統管理員與 SCADA 服務帳號可讀取，密碼 SHALL NOT 出現在安裝紀錄或命令列參數。

#### Scenario: 顯示資料庫連線資料

- **WHEN** 安裝完成
- **THEN** 完成畫面顯示資料庫連線資料，安裝人員可複製保存

#### Scenario: 一般使用者讀取設定

- **WHEN** 沒有管理員權限的 Windows 使用者開啟設定檔
- **THEN** 存取被拒

#### Scenario: 從其他電腦直接連資料庫

- **WHEN** 其他電腦連線到 SCADA 的資料庫連線埠
- **THEN** 無法連線

### Requirement: 其他電腦以加密連線使用

安裝 SHALL 自動產生案場專用的憑證並啟用 HTTPS，憑證 SHALL 涵蓋主機名稱與安裝當時的內部網路位址。未加密的連線 SHALL 只在主機本機可用。防火牆 SHALL 只對內部網路開放 HTTPS 連線埠。安裝 SHALL 提供憑證檔與在其他電腦安裝憑證的說明。連線埠已被使用時 SHALL 改用下一個可用的連線埠，並在完成畫面顯示實際網址。

#### Scenario: 其他電腦第一次連線

- **GIVEN** 其他電腦已安裝憑證檔
- **WHEN** 開啟完成畫面所顯示的網址
- **THEN** 瀏覽器不顯示憑證警告，並可登入

#### Scenario: 主機位址變更

- **WHEN** 主機換了內部網路位址後，管理員執行「更新連線憑證」
- **THEN** 新憑證涵蓋新位址，已安裝憑證檔的電腦不需重新安裝

#### Scenario: 其他電腦以未加密連線開啟

- **WHEN** 其他電腦以 `http://` 連線到主機
- **THEN** 無法使用 SCADA

### Requirement: 開機自動執行

安裝 SHALL 註冊資料庫與 SCADA 服務，並以低權限的服務帳號執行。開機自動啟動 SCADA SHALL 預設開啟，工程人員可在系統設定頁關閉；更新時 SHALL 保留該設定。服務異常結束時 SHALL 自動重新啟動。影像轉發程式 SHALL 隨 SCADA 服務啟動與停止，異常結束時 SHALL 自動恢復，且其異常 SHALL NOT 影響採集與警報。

#### Scenario: 重新開機後未登入 Windows

- **GIVEN** 開機自動啟動為開啟
- **WHEN** 主機重新開機並停在登入畫面
- **THEN** 其他電腦可開啟 SCADA 並看到採集更新

#### Scenario: 影像轉發程式異常結束

- **WHEN** 影像轉發程式被強制結束
- **THEN** SCADA 重新啟動它並恢復影像，期間採集與警報持續運作

### Requirement: 主機上的啟動與停止

安裝 SHALL 允許登入主機的一般 Windows 使用者啟動與停止 SCADA 服務，SHALL NOT 允許其變更服務的執行檔、帳號或其他設定。安裝 SHALL 建立桌面與開始功能表的「SCADA」捷徑，並使右下角圖示在使用者登入 Windows 時出現，行為依 `tray-icon`。解除安裝 SHALL 移除捷徑、登入啟動與開機工作。

#### Scenario: 一般使用者啟動與停止

- **WHEN** 沒有管理員權限的 Windows 使用者由捷徑啟動、由圖示結束 SCADA
- **THEN** 兩者都成功，不要求管理員帳號

#### Scenario: 一般使用者變更服務設定

- **WHEN** 同一使用者嘗試變更 SCADA 服務的執行檔或帳號
- **THEN** Windows 拒絕

#### Scenario: 解除安裝

- **WHEN** 解除安裝完成
- **THEN** 捷徑、右下角圖示的登入啟動與開機工作都已移除

### Requirement: 更新保留資料並可恢復

在已安裝的主機執行新版安裝檔 SHALL 進行更新，沿用原有的安裝位置、帳號、設定、憑證與資料，不再詢問管理員資料。更新前 SHALL 備份資料庫、設定與程式。更新後服務未能正常啟動時 SHALL 恢復前一版程式與資料並顯示原因。安裝檔版本比已安裝的舊時 SHALL 拒絕執行。

#### Scenario: 更新成功

- **WHEN** 以新版安裝檔更新
- **THEN** 原有帳號、設備、點位、圖控與歷史保留，畫面使用新版

#### Scenario: 更新失敗

- **WHEN** 新版資料庫升級失敗
- **THEN** 前一版程式與更新前的資料恢復，服務恢復運作，畫面說明失敗原因與備份位置

#### Scenario: 執行較舊的安裝檔

- **WHEN** 安裝檔版本比已安裝的版本舊
- **THEN** 安裝檔說明原因並結束，現有系統不變

### Requirement: 安裝失敗不留下半套系統

首次安裝中途失敗時 SHALL 移除本次建立的服務、防火牆規則、程式與資料，並顯示失敗的步驟與紀錄檔位置。

#### Scenario: 建立資料庫失敗

- **WHEN** 首次安裝在建立資料庫時失敗
- **THEN** 本次建立的內容被移除，修正問題後可直接重新執行安裝檔

### Requirement: 解除安裝詢問資料去留

解除安裝 SHALL 移除程式、服務與防火牆規則，並詢問資料是否保留，預設 SHALL 為保留。選擇刪除時 SHALL 再次確認並說明無法復原。保留資料時 SHALL 顯示資料位置，之後重新安裝 SHALL 能沿用。

#### Scenario: 保留資料後重新安裝

- **GIVEN** 解除安裝時選擇保留資料
- **WHEN** 在同一台主機重新安裝
- **THEN** 原有帳號、設定與歷史可繼續使用

#### Scenario: 刪除資料

- **WHEN** 選擇刪除資料並再次確認
- **THEN** 資料庫、設定、憑證與金鑰全部移除

#### Scenario: 無人操作的解除安裝

- **WHEN** 以靜默方式解除安裝且未指定刪除資料
- **THEN** 資料保留

### Requirement: 可驗證安裝檔來源

每個正式發行的安裝檔 SHALL 附上發布者簽章，並 SHALL 能以既有的發布者公鑰離線核對。內容被修改的安裝檔 SHALL 核對失敗。

#### Scenario: 安裝檔被修改

- **WHEN** 管理員核對內容被修改過的安裝檔
- **THEN** 核對失敗並說明不可使用
