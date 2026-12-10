# Spec Delta

## Purpose

讓工程人員依廠商提供的 BACnet 點表建立設備與物件，並以和 Modbus 相同的流程分配為設備點位。

## ADDED Requirements

### Requirement: BACnet/IP 設備維護

② 通訊連線 SHALL 列出 BACnet/IP 設備的名稱、IP、連接埠、物件數、已分配數與通訊狀態，並可新增、編輯與刪除。名稱 SHALL 不可空白，IP SHALL 為 IPv4 位址，連接埠 SHALL 為 1–65535 且預設 47808，IP 與連接埠的組合 SHALL 不可重複。仍有物件被設備點位使用時 SHALL 拒絕刪除，並以彈出提示說明原因；沒有使用時，刪除設備 SHALL 一併刪除其物件。

#### Scenario: 新增設備

- **WHEN** 工程人員新增「冰水主機 CH-02」、IP 192.168.20.12 並使用預設連接埠
- **THEN** 清單出現該設備，連接埠 47808、狀態為無資料，並展開物件清單供建立物件

#### Scenario: 重複的位址

- **GIVEN** 已有 192.168.20.31:47808 的設備「消防受信總機 FACP-01」
- **WHEN** 工程人員以相同 IP 與連接埠新增設備
- **THEN** 系統不儲存並提示已被「消防受信總機 FACP-01」使用

#### Scenario: 刪除使用中的設備

- **GIVEN** 設備有物件已分配給設備點位
- **WHEN** 工程人員刪除該設備
- **THEN** 系統拒絕並提示先在 ③ 移除點位，設備與物件不變

### Requirement: BACnet 物件

每台 BACnet/IP 設備 SHALL 維護物件清單，支援 AI、AO、AV、BI、BO、BV、MSI、MSO、MSV，物件編號 SHALL 為 0–4194302。工程人員 SHALL 可選擇類型並輸入編號範圍，或匯入 CSV／貼上表格（物件與選填備註），範圍單次最多 500 個。物件 SHALL 以「類型-編號」顯示；匯入 SHALL 接受 `AI3`、`AI:3`、`analog-input 3` 等常見寫法。同設備的重複物件 SHALL 略過並回報數量，無法辨識的列 SHALL 回報列號與原因，其餘照常加入。使用中的物件 SHALL 不可刪除。畫面 SHALL 以中文說明各物件類型的用途。

#### Scenario: 加入一段物件

- **WHEN** 工程人員選擇 BI，輸入編號 1 到 16
- **THEN** 設備新增 BI-1 至 BI-16，皆為未使用

#### Scenario: 貼上廠商點表

- **WHEN** 工程人員貼上標題列、「AI:1,出水溫度」、「analog-value 2,溫度設定」與「XX-1」
- **THEN** 系統加入 AI-1 與 AV-2 並保留備註，回報第 4 列物件不正確

### Requirement: BACnet 物件分配為設備點位

③ 的位址挑選器與位址檢查 SHALL 列出 BACnet/IP 設備及其物件，同一設備的點位 SHALL 可混用 Modbus 位址與 BACnet 物件。一個物件 SHALL 只能被一個點位使用。解碼方式 SHALL 由物件類型決定：二進位物件為位元，類比物件為工程值並可設定 0–6 位顯示小數，多狀態物件為代碼對照且代碼自 1 起。BI、AI、MSI SHALL 固定唯讀，其餘類型 SHALL 可設為可控制。類比物件 SHALL 不顯示 Modbus 的資料型別、字組順序與放大倍率設定，也不可作為 Modbus 點位的小數位或放大倍率來源。

#### Scenario: 類比物件

- **WHEN** 工程人員將 AI-1 分配為「冰水出水溫度」，單位 ℃、顯示 1 位小數
- **THEN** 讀值 7.23 在卡片顯示「7.2 ℃」，並可設定高於或低於警報

#### Scenario: 多狀態物件

- **WHEN** 工程人員分配 MSV-1 為「運轉模式」
- **THEN** 解碼為代碼對照且第一個代碼為 1；代碼設為 0 時標示多狀態代碼須自 1 起

#### Scenario: 唯讀物件

- **WHEN** 工程人員開啟使用 BI-1 的點位
- **THEN** 讀寫固定為唯讀，並說明此類物件只能讀取

#### Scenario: 由 Modbus 換成 BACnet

- **GIVEN** 可控制的點位使用 Holding Register 數值，警報為高於 30
- **WHEN** 工程人員更換位址為 AI-1
- **THEN** 點位 ID、名稱、單位與警報門檻保留，解碼改為類比並改為唯讀

### Requirement: BACnet 設定保存與權限

BACnet/IP 設備與物件 SHALL 保存在伺服器端資料庫，只有管理員與工程人員 SHALL 可以讀取與修改，其他角色的請求 SHALL 被拒絕且資料不變。伺服器 SHALL 以相同規則驗證並記錄稽核。

#### Scenario: 無權限的修改

- **WHEN** 操作員直接以 API 新增 BACnet 設備
- **THEN** 伺服器拒絕存取，資料庫中沒有新增資料
