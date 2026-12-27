# backend-module-layers Specification

## Purpose

TBD - created by archiving change layer-backend-modules. Update Purpose after archive.

## Requirements

### Requirement: 後端模組依層級單向呼叫

後端每個模組 SHALL 屬於一個層級，由下而上為共用基礎、點位、通訊、案場與設備、業務功能、流程與彙整。模組 SHALL 只呼叫同層或下層的模組，同層的模組 MUST NOT 互相呼叫。

#### Scenario: 下層呼叫上層
- **WHEN** 下層模組的程式直接使用上層模組的型別
- **THEN** 自動檢查失敗，並列出違反的模組與型別

#### Scenario: 同層互相呼叫
- **WHEN** 同層的兩個模組彼此使用對方的型別
- **THEN** 自動檢查失敗

#### Scenario: 新增模組未指定層級
- **WHEN** 新增的模組沒有列入分層
- **THEN** 自動檢查失敗

#### Scenario: 下層需要上層配合
- **WHEN** 刪除設備時需要一併移除警報規則與版面
- **THEN** 設備模組經由自己定義的介面執行，並與刪除在同一筆交易內完成

### Requirement: 其他模組只使用模組的對外入口

模組 SHALL 把供其他模組使用的服務、介面與型別放在模組最上層。其他模組 MUST NOT 直接使用功能子資料夾內的型別；資料表類別不在此限。

#### Scenario: 直接使用其他模組的內部型別
- **WHEN** 一個模組使用另一個模組功能子資料夾內的型別
- **THEN** 自動檢查失敗，並列出使用者與型別

#### Scenario: 使用資料表類別
- **WHEN** 查詢需要連結其他模組的資料表
- **THEN** 可直接使用該模組的資料表類別，仍須符合分層方向

### Requirement: 通訊模組只負責連線與讀寫

通訊模組 SHALL 只包含連線與設備的設定、讀取原始資料及寫入。解碼換算、讀值紀錄、取樣流程與匯入 MUST NOT 放在通訊模組。

#### Scenario: 通訊不依賴業務功能
- **WHEN** 檢查通訊模組使用的其他模組
- **THEN** 只有共用基礎與點位

#### Scenario: 通訊協定彼此獨立
- **WHEN** 新增或修改一種通訊協定
- **THEN** 該協定只使用通訊共用部分，不使用其他協定的程式

### Requirement: 分層調整不改變使用功能

分層調整 SHALL 維持既有的網址、權限、回應內容、資料表與執行結果。

#### Scenario: 調整前後比對
- **WHEN** 完成任一批調整
- **THEN** 既有的後端與整合測試不修改預期結果即全部通過，介面文件的網址與內容不變，且沒有待產生的資料庫遷移
