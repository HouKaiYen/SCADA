## ADDED Requirements

### Requirement: 位址備註的儲存時機

位址備註 SHALL 在離開欄位或按 Enter 時儲存一次，輸入途中 SHALL 保留使用者打的全部文字。儲存失敗時 SHALL 顯示原因。

#### Scenario: 連續輸入備註

- **WHEN** 工程人員在備註欄連續輸入「一樓冰水主機」後離開欄位
- **THEN** 系統只儲存一次，備註為完整的「一樓冰水主機」
