## ADDED Requirements

### Requirement: 自動化測試使用自行啟動的 Modbus 從站

需要點位讀值的 BDD 與整合測試 SHALL 由測試程式啟動 Modbus TCP 從站、把測試用設備設定為連到該從站，並透過改變從站暫存器或線圈來產生讀值；測試 SHALL NOT 依賴產品內建的模擬來源或測試專用的寫值端點。

#### Scenario: 共用從站輔助模組涵蓋常用功能碼

- **WHEN** 測試啟動共用的 Modbus TCP 從站
- **THEN** 從站回應讀取線圈、離散輸入、保持暫存器、輸入暫存器，以及寫入單一與多個線圈和暫存器；可由測試程式設定與讀回指定位址的值，並可模擬無回應或例外碼

#### Scenario: 以從站值驅動既有行為驗證

- **WHEN** 測試改變從站的暫存器值並等待採集週期
- **THEN** 點位最新值、警報、互鎖、畫面訂閱與圖控取樣等既有行為驗證，與改用從站前的預期結果相同

#### Scenario: 測試結束釋放資源

- **WHEN** 測試套件結束或失敗
- **THEN** 從站關閉所有連線與連接埠，不影響下一個套件使用相同埠號

### Requirement: 測試資料不使用已移除的協定

測試建立的設備與點位 SHALL 使用 `modbus` 或 `bacnetIp` 協定，xUnit 與 BDD 的固定資料中 SHALL NOT 出現 `simulation` 協定值，但驗證「拒絕 `simulation`」的負向測試除外。

#### Scenario: 全測試不含模擬協定

- **WHEN** 搜尋 `src/`、`tests/`、`web/tests/` 中以 `simulation` 作為通訊協定值的程式
- **THEN** 只剩驗證被拒絕的負向測試
