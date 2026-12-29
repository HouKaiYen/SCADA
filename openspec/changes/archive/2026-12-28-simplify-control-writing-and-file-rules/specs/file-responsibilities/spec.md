## ADDED Requirements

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
