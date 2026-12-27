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
