# Spec Delta

## ADDED Requirements

### Requirement: 同一份設定只有一個寫入入口

點位的通訊位址、解碼、啟用與單點警報 SHALL 只由設備點位（`PUT /api/equipment/{id}/points`）、點表匯入、設備匯入與套用設定版本修改；多點警報 SHALL 只由警報群組修改。伺服器 SHALL NOT 提供繞過這些檢查的其他寫入 API。

#### Scenario: 呼叫已移除的 API

- **WHEN** 工程人員呼叫 `PATCH /api/points`、`PUT /api/points/{id}/binding`、`PUT /api/points/{id}/decoding` 或 `POST /api/alarm-rules`
- **THEN** 伺服器回 404 或 405，點位與警報設定不變

### Requirement: 檢查但不保存以預覽資源表示

「檢查但不保存」的功能 SHALL 以 POST 建立預覽資源表示（路徑以 `-previews` 結尾），回傳檢查結果與錯誤清單，SHALL NOT 修改任何保存的資料、點位額度或稽核以外的狀態。預覽與實際保存 SHALL 使用相同的驗證規則。

#### Scenario: 連動規則試算

- **WHEN** 工程人員呼叫 `POST /api/control/interlocks/{id}/evaluation-previews`，內容含未接上輸入的節點
- **THEN** 回傳與發布時相同的錯誤清單，規則的草稿與發布版本不變，也不送出控制

## MODIFIED Requirements

### Requirement: 兩段式匯入

匯入 SHALL 先以 `POST` 建立匯入資源（狀態 `preview`），回傳匯入識別碼、每列檢查結果與錯誤列，不修改正式資料；再以 `PATCH` 將狀態改為 `applied` 套用。套用 SHALL 使用建立時檢查過的內容，正式資料在建立後已被他人修改時 SHALL 回 409 且不部分套用。未套用的匯入 SHALL 在 30 分鐘後失效，之後套用回 404。

#### Scenario: 預覽後套用點位匯入

- **WHEN** 工程人員 `POST /api/equipment/point-table-imports` 上傳點表，確認結果後 `PATCH /api/equipment/point-table-imports/{id}` 內容 `{"status": "applied"}`
- **THEN** 建立時正式點位不變；套用後點位依點表建立，回傳狀態 `applied`

#### Scenario: 匯入已失效

- **WHEN** 建立匯入 30 分鐘後才套用
- **THEN** 回 404，正式資料不變，使用者需重新上傳

## REMOVED Requirements

### Requirement: 預覽以資源表示

**Reason**: 設備點位的預覽 API 已移除，規則本身改寫為「檢查但不保存以預覽資源表示」。
**Migration**: 直接儲存設備點位，錯誤清單與原預覽相同，被拒絕時資料不變。
