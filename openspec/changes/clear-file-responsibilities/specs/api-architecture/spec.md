## MODIFIED Requirements

### Requirement: 兩段式匯入

匯入 SHALL 先以 `POST` 建立匯入資源（狀態 `preview`），回傳匯入識別碼、每列檢查結果與錯誤列，不修改正式資料；再以 `PATCH` 將狀態改為 `applied` 套用。套用 SHALL 使用建立時檢查過的內容，正式資料在建立後已被他人修改時 SHALL 回 409 且不部分套用。未套用的匯入 SHALL 在 30 分鐘後失效，之後套用回 404。因匯入而移除發生中警報的條件時，SHALL 只在套用存檔後通知操作席該警報已復歸。

#### Scenario: 預覽後套用點位匯入

- **WHEN** 工程人員 `POST /api/equipment/point-table-imports` 上傳點表，確認結果後 `PATCH /api/equipment/point-table-imports/{id}` 內容 `{"status": "applied"}`
- **THEN** 建立時正式點位不變；套用後點位依點表建立，回傳狀態 `applied`

#### Scenario: 匯入已失效

- **WHEN** 建立匯入 30 分鐘後才套用
- **THEN** 回 404，正式資料不變，使用者需重新上傳

#### Scenario: 預覽會移除警報條件的點表

- **GIVEN** 某點位的警報正在發生
- **WHEN** 工程人員上傳取消該點位警報條件的點表，只查看預覽
- **THEN** 操作席不會收到復歸通知，警報仍為發生中；套用後才通知復歸
