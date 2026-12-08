# Spec Delta

## Purpose

讓工程人員在開站時建立並檢視案場的通訊通道，作為設備與點位綁定的基礎，並在維運時快速看出哪條通道通訊異常。

## ADDED Requirements

### Requirement: 通訊清單

工程建置流程的 ② 通訊連線 SHALL 分區列出 Modbus TCP、Modbus RTU 匯流排與 BACnet/IP 設備。Modbus TCP 連線涵蓋下掛 RTU 設備的閘道及直連的 Modbus TCP IO 設備，兩者以相同方式建立，連到閘道或設備本身的 IP。Modbus TCP 連線 SHALL 顯示盤名、主機與連接埠；Modbus RTU 匯流排 SHALL 顯示盤名、COM 埠與串列參數（鮑率、資料位元、同位元、停止位元）。每條 Modbus 連線 SHALL 顯示掛載的設備數與通訊狀態，並可展開查看掛載設備的名稱、Unit ID 與各自的通訊狀態。沒有任何連線時 SHALL 顯示引導新增的說明。

#### Scenario: 查看已建立的通訊

- **GIVEN** 案場有一台 Modbus TCP 閘道掛載三台設備，一條 RTU 匯流排掛載兩台設備
- **WHEN** 工程人員開啟 ② 通訊連線
- **THEN** 頁面分別列出閘道與匯流排的參數、設備數及通訊狀態，展開後可看到每台設備的 Unit ID

#### Scenario: 尚未建立通訊

- **WHEN** 工程人員在沒有任何連線的案場開啟 ② 通訊連線
- **THEN** 頁面說明尚未建立通訊通道並提供新增連線

### Requirement: 新增與編輯 Modbus 連線

具配置權限的人員 SHALL 可以新增與編輯 Modbus TCP 連線及 Modbus RTU 匯流排。所有連線 SHALL 有不可空白的盤名，標示閘道或匯流排所在的盤體。Modbus TCP SHALL 指定主機與 1–65535 的連接埠，主機與連接埠的組合 SHALL 不可重複。Modbus RTU SHALL 指定 `COM{n}` 格式的序列埠、正整數鮑率、資料位元 8、同位元 none／even／odd 及停止位元 1 或 2，序列埠 SHALL 不可重複。連線建立後 SHALL 不可變更通訊類型。驗證失敗時 SHALL 不儲存並在對應欄位提示原因；伺服器 SHALL 以相同規則拒絕不合規的請求。

#### Scenario: 新增 Modbus TCP 閘道

- **WHEN** 工程人員新增盤名「B1 機房閘道」、主機 192.168.10.20、連接埠 502 的 Modbus TCP 連線
- **THEN** 清單出現該閘道，設備數為 0、狀態為無資料

#### Scenario: 新增直連的 Modbus TCP IO 設備

- **WHEN** 工程人員以 IO 模組本身的 IP 192.168.10.31、連接埠 502 新增 Modbus TCP 連線，並於 ③ 建立該 IO 設備、選擇此連線及 Unit ID 1
- **THEN** ② 的 Modbus TCP 區列出此連線，掛載一台設備

#### Scenario: 重複的序列埠

- **GIVEN** 已有使用 COM3 的 RTU 匯流排
- **WHEN** 工程人員新增另一條 COM3 的匯流排
- **THEN** 系統不儲存並提示 COM3 已被使用

#### Scenario: 編輯不可變更類型

- **WHEN** 工程人員編輯既有的 Modbus TCP 連線
- **THEN** 只能修改盤名、主機與連接埠，無法改為 RTU

### Requirement: 刪除連線

具配置權限的人員 SHALL 可以刪除沒有設備掛載的 Modbus 連線。仍有設備掛載時，系統 SHALL 拒絕刪除並顯示掛載的設備數，伺服器 SHALL 同樣拒絕此類請求。

#### Scenario: 刪除仍有設備的連線

- **GIVEN** B1 機房閘道掛載三台設備
- **WHEN** 工程人員刪除 B1 機房閘道
- **THEN** 系統拒絕並提示仍有三台設備使用此連線，需先在 ③ 設備與點位移除或改掛

### Requirement: 通訊狀態彙總

每條 Modbus 連線與每台 BACnet/IP 設備的通訊狀態 SHALL 依其設備點位最近一次的資料品質彙總：所有點位品質正常為「正常」，全部為通訊中斷為「中斷」，兩者皆有為「部分中斷」，沒有掛載設備或沒有任何點位資料為「無資料」。狀態 SHALL 以文字及圖示呈現，不只依賴顏色。

#### Scenario: 部分設備中斷

- **GIVEN** RTU 匯流排上一台設備點位正常、另一台全部通訊中斷
- **WHEN** 工程人員查看通訊清單
- **THEN** 該匯流排狀態為「部分中斷」，展開後可看出是哪一台中斷

### Requirement: BACnet/IP 設備位址列示

② 通訊連線 SHALL 唯讀列出 BACnet/IP 設備的名稱、IP 位址、連接埠與通訊狀態，並說明位址於 ③ 設備與點位設定。

#### Scenario: 查看 BACnet 設備

- **WHEN** 案場有 BACnet/IP 設備，工程人員開啟 ② 通訊連線
- **THEN** BACnet/IP 區列出各設備位址與狀態，沒有編輯或刪除操作

### Requirement: 連線保存與權限

Modbus 連線 SHALL 保存在伺服器端資料庫。只有管理員與工程人員 SHALL 可以讀取與修改通訊設定，其他角色的請求 SHALL 被拒絕且資料不變。新增、編輯與刪除成功或被拒絕 SHALL 記錄稽核。

#### Scenario: 無權限的修改

- **WHEN** 操作員直接以 API 新增 Modbus 連線
- **THEN** 伺服器拒絕存取，資料庫中沒有新增連線

#### Scenario: 修改留下稽核

- **WHEN** 工程人員成功修改閘道的主機位址
- **THEN** 稽核紀錄包含操作者、時間、對象連線與結果
