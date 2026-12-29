# bacnet-objects Specification

## Purpose

讓工程人員依廠商提供的 BACnet 點表建立設備與物件，並以和 Modbus 相同的流程分配為設備點位。

## Requirements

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

### Requirement: BACnet 控制寫入

可控制的設備點位使用 BO、BV、AO、AV、MSO 或 MSV 物件時，設備控制入口 SHALL 以優先權 8 寫入 Present_Value：二進位物件寫 0 或 1（列舉，套用訊號反向），類比物件寫 REAL，多狀態物件寫代碼（不帶號整數，須在代碼對照內）。控制權限、控制確認、稽核、控制紀錄、實際值確認與失敗回報 SHALL 與 Modbus 點位相同；排程、連動、虛擬按鍵、控制群組與需量卸載 SHALL 同樣適用。設備回錯誤、沒有回應或無法送出時 SHALL 紀錄為寫入失敗，SHALL NOT 顯示成功，也 SHALL NOT 重送。

#### Scenario: 寫入類比值

- **WHEN** 操作員對使用 AV-2 的可控制點位送出 25.5
- **THEN** 設備收到一次 WriteProperty，值為 REAL 25.5、優先權 8；讀回相同值後控制紀錄為已確認

#### Scenario: 寫入二進位與多狀態

- **WHEN** 操作員啟動使用 BO-1 的點位，並把使用 MSV-1 的點位設為代碼 2
- **THEN** BO-1 收到列舉 1、MSV-1 收到不帶號整數 2，優先權皆為 8

#### Scenario: 設備回應錯誤

- **WHEN** 設備對 WriteProperty 回應錯誤或沒有回應
- **THEN** API 回 502、控制紀錄為寫入失敗，設備只收到一次寫入要求

#### Scenario: 唯讀物件或不可控制點位

- **WHEN** 對使用 AI-1 或未設為可控制的點位送出控制值
- **THEN** 請求被拒絕，設備沒有收到寫入

### Requirement: 交還設備自動控制

系統 SHALL 提供獨立的控制動作「交還設備自動控制」（`POST /api/points/{pointId}/commands`，`kind` 為 `release`），以優先權 8 寫入 NULL。它 SHALL 只適用可控制的 BACnet 點位，其他點位 SHALL 回 400 且不寫入任何設備。有狀態的開關點位 SHALL 需要啟動與停止權限，其他點位 SHALL 需要調整設定值權限。每次交還 SHALL 記錄稽核與控制紀錄。伺服器 SHALL NOT 自動交還。監控畫面的控制卡片 SHALL 只在可交還且有控制權時顯示按鈕並說明「按下交還前，設備自己的排程不會生效」，按下後 SHALL 先確認。

#### Scenario: 交還

- **GIVEN** SCADA 已對 AV-2 寫入 25.5
- **WHEN** 操作員按下「交還設備自動控制」並確認
- **THEN** 設備收到值為 NULL、優先權 8 的 WriteProperty，控制紀錄顯示「交還設備自動控制」

#### Scenario: Modbus 點位要求交還

- **WHEN** 對 Modbus 點位送出 `release`
- **THEN** 回 400，設備沒有收到寫入

#### Scenario: 無權限的交還

- **WHEN** 沒有控制權限的帳號送出 `release`
- **THEN** 回 403，設備沒有收到寫入

#### Scenario: 僅供查看

- **WHEN** 沒有控制權或僅供查看的使用者開啟控制卡片
- **THEN** 沒有交還按鈕

### Requirement: BACnet 設備通訊狀態

通訊狀態 API 與「通訊狀態」頁 SHALL 列出每台 BACnet/IP 設備的啟用狀態、狀態、原因（連線失敗、連線逾時、設備回應錯誤、部分點位異常）、異常開始時間與最近成功時間，任何已登入者可讀。具控制權限者 SHALL 可用 `PATCH /api/communication-status/bacnet-devices/{id}` 停用與恢復並記錄稽核；停用後採集 SHALL NOT 讀取該設備，其點位品質為已停用。

#### Scenario: 設備沒有回應

- **WHEN** BACnet 設備不回應 ReadProperty
- **THEN** 該設備狀態為異常、原因「連線逾時」，有異常開始時間

#### Scenario: 停用與恢復

- **WHEN** 操作員停用該設備後再恢復
- **THEN** 停用期間不讀取且點位品質為已停用，恢復後重新讀取，紀錄頁出現停用與恢復

### Requirement: BACnet 設定保存與權限

BACnet/IP 設備與物件 SHALL 保存在伺服器端資料庫，只有管理員與工程人員 SHALL 可以讀取與修改，其他角色的請求 SHALL 被拒絕且資料不變。伺服器 SHALL 以相同規則驗證並記錄稽核。

#### Scenario: 無權限的修改

- **WHEN** 操作員直接以 API 新增 BACnet 設備
- **THEN** 伺服器拒絕存取，資料庫中沒有新增資料

### Requirement: 一次讀取多個物件

BACnet 採集 SHALL 將同一台設備的啟用物件合併讀取，每次最多 20 個物件。其中一個物件讀取失敗時，SHALL 只有該點位標示失敗。

#### Scenario: 合併讀取

- **GIVEN** 一台設備有 45 個啟用物件
- **WHEN** 採集服務執行一輪取樣
- **THEN** 系統以三次請求讀取，而非 45 次

#### Scenario: 其中一個物件不存在

- **WHEN** 設備回應其中一個物件不存在
- **THEN** 只有該點位標示設備回應錯誤，其他點位的讀值正常更新

### Requirement: 設備不支援一次讀取多個物件

設備拒絕或不回應合併讀取，但能回應單一讀取時，系統 SHALL 自動縮小每次的數量，直到改為逐一讀取，不需要工程人員設定。系統 SHALL 記住該設備可用的數量，並在 10 分鐘後重新嘗試合併讀取。

#### Scenario: 設備拒絕合併讀取

- **GIVEN** 設備只支援一次讀取一個物件
- **WHEN** 採集服務執行取樣
- **THEN** 該設備的點位都有讀值，下一輪直接逐一讀取

### Requirement: 設備沒有回應時快速結束

設備連續 2 次沒有回應時，系統 SHALL 將該設備這一輪其餘的點位標示為逾時，不再逐點等待。下一輪 SHALL 從不同的點位開始嘗試，設備恢復回應後 SHALL 立即讀取全部點位。

#### Scenario: 設備離線

- **GIVEN** 一台有 100 個點位的設備離線
- **WHEN** 採集服務讀取該設備
- **THEN** 系統在數秒內將全部點位標示為逾時

#### Scenario: 前面的物件都沒有回應

- **GIVEN** 設備不回應不存在的物件，且前 2 個點位的物件不存在
- **WHEN** 採集服務執行數輪取樣
- **THEN** 其他點位仍取得讀值

### Requirement: 多台設備同時讀取

系統 SHALL 能同時讀取多台 BACnet 設備，設備之間不得因等待回應而互相延後。採集中的設備 SHALL 沿用連線，不每輪重新開啟；停用、刪除或變更設定後 SHALL 關閉。

#### Scenario: 200 台設備同時採集

- **GIVEN** 200 台設備各有 50 個物件，每次回應需要 20 毫秒
- **WHEN** 系統持續採集
- **THEN** 每台設備每秒至少完成一輪
