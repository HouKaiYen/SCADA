# file-responsibilities Specification

## Purpose

讓每個程式檔只做一件清楚的事：請求入口、流程、規則與畫面各有固定位置，同一條規則只寫一次，也不為了分工而拆出過多小檔案，方便日後查找與維護。

## Requirements

### Requirement: 後端檔案職責

Controller SHALL 只檢查請求、呼叫 Service 並轉換回應；跨多個步驟的流程與交易 SHALL 放在 Service。不需要查資料庫的判斷 SHALL 可以單獨測試。

#### Scenario: 開啟攝影機預覽

- **WHEN** 工程人員開啟攝影機預覽，但同時預覽的數量已滿
- **THEN** 由 Service 判斷並回報名額已滿，Controller 只轉成 503 回應

### Requirement: 除非必要不拆分類別

同一個資源的請求入口與流程 SHALL 以一個 Controller 與一個 Service 為原則。只有在兩個以上的地方使用、合併後約超過 300 行，或框架與介面替換需要時，才 SHALL 拆成獨立類別。模組最上層 SHALL 只放模組註冊、Controller 與其他模組使用的型別；只有模組自己使用的檔案達四個以上時 SHALL 收進子資料夾。

#### Scenario: 確認警報

- **WHEN** 開發人員要查看警報的查詢、則數與確認流程
- **THEN** 三者都在 `AlarmService`，不必開啟其他 Service

#### Scenario: 檢視模組最上層

- **WHEN** 開發人員展開警報模組
- **THEN** 最上層只有模組註冊、Controller 與其他模組使用的型別，其餘在子資料夾

### Requirement: 規則只有一份

同一條業務規則或對照 SHALL 只定義一次，其他地方引用同一份。

#### Scenario: 警報等級的優先順序

- **WHEN** 點位警報、連動警報、需量警報與點表匯入各自需要等級的優先順序
- **THEN** 都使用同一份對照，「重大」在每一處都排在「一般」與「提示」之前

### Requirement: 前端檔案職責

畫面元件 SHALL 只負責顯示與接收操作。計算與判斷 SHALL 放在 `model/` 且不引用 React；讀寫伺服器與狀態流程 SHALL 放在 `hooks/` 或 `api/`；`app/pages` SHALL 只組合各功能。

#### Scenario: 本月電費比較

- **WHEN** 上月同期的資料不完整
- **THEN** 是否可以比較由 `model/` 的計算決定，元件只顯示結果，該計算可以不開畫面單獨測試

### Requirement: 控制寫入可依協定擴充

設備控制的核心流程 SHALL 透過同一個寫入介面送出命令，不直接使用個別協定的寫入類別。各協定的寫入 SHALL 各自實作並註冊。受理順序與單筆失敗不影響其他命令的行為 SHALL 維持不變。

#### Scenario: 新增一種通訊協定的寫入

- **WHEN** 開發人員要讓控制支援新的協定
- **THEN** 新增一個寫入實作並註冊，控制服務的送出流程不需修改

#### Scenario: 一筆寫入出錯

- **WHEN** 同時受理兩筆命令，第一筆的寫入發生錯誤
- **THEN** 第一筆記為失敗，第二筆仍正常寫入

### Requirement: 前端檔案行數上限

前端 `.ts` 檔 SHALL 不超過 400 行，組件檔 SHALL 不超過 300 行，由 ESLint 檢查；測試與自動產生的檔案除外。超過時 SHALL 按主題拆分，功能的對外匯出不變。

#### Scenario: 純邏輯檔超過上限

- **WHEN** 開發人員讓一個 `model/` 檔超過 400 行
- **THEN** `npm run lint` 失敗並指出該檔

### Requirement: 唯讀查詢的命名

只讀取資料、供其他程式使用的類別 SHALL 以 `Reader` 結尾，不混用 `Query` 或 `Catalog`。領域名詞的對照表 SHALL 保留原名。

#### Scenario: 查詢操作紀錄

- **WHEN** 開發人員尋找讀取操作紀錄的類別
- **THEN** 類別名稱為 `OperationLogReader`
