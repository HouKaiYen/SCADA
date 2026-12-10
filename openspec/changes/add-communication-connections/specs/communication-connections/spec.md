# Spec Delta

## Purpose

讓工程人員在開站時依接線資料建立通訊通道、通訊模組與模組的通訊位址，作為設備點位分配的基礎，並在維運時快速看出哪條通道或哪個模組通訊異常。

## ADDED Requirements

### Requirement: 通訊清單

工程建置流程的 ② 通訊連線 SHALL 分區列出 Modbus TCP、Modbus RTU 匯流排與 BACnet/IP 設備。Modbus TCP 連線涵蓋下掛 RTU 設備的閘道及直連的 Modbus TCP IO 設備，兩者以相同方式建立，連到閘道或設備本身的 IP。Modbus TCP 連線 SHALL 顯示 IP 與連接埠；Modbus RTU 匯流排 SHALL 顯示 COM 埠與串列參數（鮑率、資料位元、同位元、停止位元）。每條 Modbus 連線 SHALL 顯示通訊模組數與通訊狀態，並可展開管理其通訊模組。沒有任何連線時 SHALL 顯示引導新增的說明。

#### Scenario: 查看已建立的通訊

- **GIVEN** 閘道 192.168.10.20:502 下有 IO 模組與電表兩個通訊模組
- **WHEN** 工程人員開啟 ② 通訊連線並展開該連線
- **THEN** 頁面列出連線參數、模組數與通訊狀態，展開後列出各模組的 Unit ID、通訊位址數與已分配數

#### Scenario: 尚未建立通訊

- **WHEN** 工程人員在沒有任何連線的案場開啟 ② 通訊連線
- **THEN** 頁面說明尚未建立通訊通道並提供新增連線

### Requirement: 新增與編輯 Modbus 連線

具配置權限的人員 SHALL 可以新增與編輯 Modbus TCP 連線及 Modbus RTU 匯流排。連線 SHALL 不另設名稱，畫面與訊息以「IP:連接埠」或 COM 埠辨識連線。Modbus TCP SHALL 指定 IP 與 1–65535 的連接埠，IP 與連接埠的組合 SHALL 不可重複。Modbus RTU SHALL 指定 `COM{n}` 格式的序列埠、正整數鮑率、資料位元 8、同位元 none／even／odd 及停止位元 1 或 2，序列埠 SHALL 不可重複。連線建立後 SHALL 不可變更通訊類型。驗證失敗時 SHALL 不儲存並在對應欄位提示原因；伺服器 SHALL 以相同規則拒絕不合規的請求。

#### Scenario: 新增 Modbus TCP 閘道

- **WHEN** 工程人員新增 IP 192.168.10.20、連接埠 502 的 Modbus TCP 連線
- **THEN** 清單出現該連線，模組數為 0、狀態為無資料

#### Scenario: 新增直連的 Modbus TCP IO 設備

- **WHEN** 工程人員以 IO 模組本身的 IP 192.168.10.31、連接埠 502 新增 Modbus TCP 連線，並在其下建立 Unit ID 1 的通訊模組
- **THEN** ② 的 Modbus TCP 區列出此連線與其模組

#### Scenario: 重複的序列埠

- **GIVEN** 已有使用 COM3 的 RTU 匯流排
- **WHEN** 工程人員新增另一條 COM3 的匯流排
- **THEN** 系統不儲存並提示 COM3 已被使用

#### Scenario: 編輯不可變更類型

- **WHEN** 工程人員編輯既有的 Modbus TCP 連線
- **THEN** 只能修改 IP 與連接埠，無法改為 RTU

### Requirement: 刪除連線

具配置權限的人員 SHALL 可以刪除沒有通訊模組的 Modbus 連線。仍有通訊模組時，系統 SHALL 拒絕刪除並顯示模組數，伺服器 SHALL 同樣拒絕此類請求。

#### Scenario: 刪除仍有模組的連線

- **GIVEN** 連線 192.168.10.20:502 下有三個通訊模組
- **WHEN** 工程人員刪除該連線
- **THEN** 系統拒絕並提示仍有三個通訊模組，需先刪除模組

### Requirement: 刪除被拒提示

刪除連線、通訊模組或通訊位址被拒時，② 通訊連線 SHALL 以彈出式提示框顯示原因，以遞減的進度條表示剩餘時間，3 秒後自動關閉，並可手動關閉。滑鼠停留或鍵盤焦點在提示框時 SHALL 暫停倒數。再次被拒時 SHALL 顯示最新原因並重新倒數。提示框 SHALL 不攔截頁面其他操作。

#### Scenario: 倒數後自動關閉

- **GIVEN** 通訊模組 ADAM-6050 有 6 個位址已分配給設備
- **WHEN** 工程人員刪除該模組
- **THEN** 彈出提示框說明需先在 ③ 取消分配，進度條於 3 秒內走完後自動關閉，模組仍保留

#### Scenario: 停留時暫停倒數

- **WHEN** 工程人員將滑鼠移到提示框上
- **THEN** 進度條暫停，移開後從剩餘時間繼續

### Requirement: 通訊模組

每條 Modbus 連線下 SHALL 可以建立通訊模組（例如 IO 模組、PLC、電表），每個模組有不可空白的名稱與 Unit ID。Modbus TCP 的 Unit ID SHALL 為 0–255，Modbus RTU 為 1–247，同一連線內 Unit ID SHALL 不可重複。修改模組的 Unit ID 後，該模組所有通訊位址 SHALL 改用新的 Unit ID 通訊，不需逐一修改點位。模組仍有通訊位址被設備點位使用時 SHALL 不可刪除；沒有使用時，刪除模組 SHALL 一併刪除其通訊位址。

#### Scenario: 重複的 Unit ID

- **GIVEN** 連線 192.168.10.20:502 已有 Unit ID 10 的電表 PM-01
- **WHEN** 工程人員在同一連線新增 Unit ID 10 的模組
- **THEN** 系統不儲存並提示 Unit ID 10 已被「電表 PM-01」使用

#### Scenario: 更換模組站號

- **GIVEN** IO-B1A 的 Unit ID 為 1，其位址已分配給 AHU-01 與 EF-01 的點位
- **WHEN** 工程人員把 IO-B1A 的 Unit ID 改為 5
- **THEN** 兩台設備的點位改以 Unit ID 5 讀寫，點位 ID 與歷史保留

#### Scenario: 刪除已分配的模組

- **WHEN** 工程人員刪除仍有 6 個位址被設備點位使用的模組
- **THEN** 系統拒絕並提示需先在 ③ 移除這些點位

### Requirement: 通訊位址

每個通訊模組 SHALL 維護其通訊位址清單，每個位址為一個位元或一個 16 位元暫存器。位址 SHALL 以 Modbus 參考位址輸入與顯示：0xxxx 為 Coil、1xxxx 為 Discrete Input、3xxxx 為 Input Register、4xxxx 為 Holding Register，自 1 起算；超過 9999 時使用 6 碼（例如 410001）。系統 SHALL 以區段與自 0 起算的協定位址保存。工程人員 SHALL 可以用起訖位址加入一段範圍，或匯入 CSV／貼上表格（欄位為位址與選填備註，第一列為標題時略過），單次最多 500 個位址。起訖位址 SHALL 在同一區段；同模組同區段同位址 SHALL 不重複，重複者略過並回報數量；無法辨識的列 SHALL 回報列號與原因，其餘列照常加入。每個位址 SHALL 可填寫備註並顯示使用情形（被哪台設備的哪個點位使用，或作為小數位、放大倍率來源）。被使用中的位址 SHALL 不可刪除。新建立的位址 SHALL 預設不啟用採集，不計入點位額度。

#### Scenario: 研華 DO 自 00017 起

- **WHEN** 工程人員在 ADAM-6050 模組加入 00001 到 00012 與 00017 到 00022 兩段位址
- **THEN** 模組新增 18 個位址，位址清單依區段與位址排序，皆為未使用

#### Scenario: 匯入含錯誤列的點表

- **WHEN** 工程人員貼上含標題列、兩列合法位址與一列「DI0」的表格
- **THEN** 系統加入兩個位址，並回報第 4 列位址不正確

#### Scenario: 起訖不同區段

- **WHEN** 工程人員輸入起始 00017、結束 10001
- **THEN** 系統不加入任何位址並提示起訖須在同一區段

#### Scenario: 刪除使用中的位址

- **WHEN** 工程人員刪除已作為「累積電能」小數位來源的 40011
- **THEN** 系統拒絕並提示該位址正被使用

### Requirement: 協定位址輸入

加入位址範圍時 SHALL 可選擇位址格式：參考位址（00001、40001），或協定位址（Modbus 封包中的位址，自 0 起算）加上區段。協定位址 SHALL 為 0–65535 的整數，系統換算為參考位址後加入，並在加入前顯示換算結果。廠商文件以封包位址列示時（例如「Coil 1」「Starting Address 0x0001」），工程人員 SHALL 可直接照表輸入，不需自行加減 1。

#### Scenario: 依協定位址加入 Coil

- **GIVEN** 燈控廠商文件寫個別迴路 Coil 1–4（封包位址 0x0001–0x0004）
- **WHEN** 工程人員選協定位址、區段 Coil，輸入 1 到 4
- **THEN** 加入前顯示「參考位址 00002–00005」，加入後清單為 00002–00005

#### Scenario: 協定位址超出範圍

- **WHEN** 工程人員輸入協定位址 70000
- **THEN** 系統提示協定位址須為 0–65535 的整數，不加入任何位址

### Requirement: 通訊執行

通訊模組與位址的設定 SHALL 由後端既有的 NModbus 驅動執行：讀取依區段使用 Read Coils、Read Discrete Inputs、Read Input Registers、Read Holding Registers，並以模組所屬連線與 Unit ID 通訊。只有被設備點位使用（包括作為小數位、放大倍率來源）而啟用的位址 SHALL 被採集。連線或模組參數變更後，採集 SHALL 於下一輪取樣使用新參數。

#### Scenario: 透過閘道讀取不同模組

- **GIVEN** 連線 192.168.10.20:502 下有 Unit ID 1 與 10 的兩個模組，各有已啟用的位址
- **WHEN** 採集服務執行一輪取樣
- **THEN** 系統以同一 IP 與連接埠，分別用 Unit ID 1 與 10 讀取各自的位址

#### Scenario: 未使用的位址不採集

- **WHEN** 模組有 16 個 DI 位址，只有 4 個被設備點位使用
- **THEN** 採集只讀取這 4 個位址，點位額度只計入這 4 個位址

### Requirement: 通訊狀態彙總

每條 Modbus 連線、每個通訊模組與每台 BACnet/IP 設備的通訊狀態 SHALL 依其已啟用位址最近一次的資料品質彙總：全部正常為「正常」，全部通訊中斷為「中斷」，兩者皆有為「部分中斷」，沒有已啟用位址或沒有資料為「無資料」。狀態 SHALL 以文字及圖示呈現，不只依賴顏色。

#### Scenario: 某個模組中斷

- **GIVEN** 連線 192.168.10.20:502 下 IO 模組通訊正常，電表模組全部通訊中斷
- **WHEN** 工程人員查看通訊清單
- **THEN** 該連線狀態為「部分中斷」，展開後電表模組為「中斷」

### Requirement: BACnet/IP 設備位址列示

② 通訊連線 SHALL 唯讀列出 BACnet/IP 設備的名稱、IP 位址、連接埠與通訊狀態。BACnet 物件的位址與分配方式另案定義。

#### Scenario: 查看 BACnet 設備

- **WHEN** 案場有 BACnet/IP 設備，工程人員開啟 ② 通訊連線
- **THEN** BACnet/IP 區列出各設備位址與狀態，沒有編輯或刪除操作

### Requirement: 連線保存與權限

Modbus 連線、通訊模組與通訊位址 SHALL 保存在伺服器端資料庫。只有管理員與工程人員 SHALL 可以讀取與修改通訊設定，其他角色的請求 SHALL 被拒絕且資料不變。新增、編輯與刪除成功或被拒絕 SHALL 記錄稽核。

#### Scenario: 無權限的修改

- **WHEN** 操作員直接以 API 新增 Modbus 連線或通訊位址
- **THEN** 伺服器拒絕存取，資料庫中沒有新增資料

#### Scenario: 修改留下稽核

- **WHEN** 工程人員成功修改模組的 Unit ID
- **THEN** 稽核紀錄包含操作者、時間、對象模組與結果
