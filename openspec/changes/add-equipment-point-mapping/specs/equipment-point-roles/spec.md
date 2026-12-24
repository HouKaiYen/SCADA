# Spec Delta

## MODIFIED Requirements

### Requirement: 點位訊號型別

每個點位 SHALL 有一個訊號型別，值為 `DI`、`DO`、`AI`、`AO` 或 `MultiState`，由系統依點位的位址區段、讀寫設定與解碼方式推定，工程人員不直接編輯：Coil 與 Discrete Input 的位元點位與暫存器位元點位唯讀為 DI、可控制為 DO；數值點位與以數值顯示的位元欄位唯讀為 AI、可控制為 AO；多狀態點位（代碼對照、以代碼顯示的位元欄位、多位元組合）不論唯讀或可控制皆為 MultiState，是否可控制由讀寫設定表示。變更位址、讀寫或解碼後訊號型別 SHALL 隨之更新，點位 ID 與歷史資料保留。

#### Scenario: 既有點位推定訊號型別

- **WHEN** 系統升級到本版本，既有點位綁定 Modbus discreteInput、coil、inputRegister、holdingRegister
- **THEN** 點位依位址區段與既有控制設定推定訊號型別，點位 ID 與歷史不變

#### Scenario: 可控制的代碼對照

- **WHEN** 工程人員將冷氣運轉模式（代碼對照）設為可控制
- **THEN** 訊號型別仍為 MultiState，卡片以選單控制呈現

#### Scenario: 修改訊號型別

- **WHEN** 工程人員將 Holding Register 數值點位由唯讀改為可控制
- **THEN** 點位訊號型別由 AI 變為 AO，卡片改以設定值控制呈現

## REMOVED Requirements

### Requirement: 點位角色

**Reason**: 角色以間接方式描述點位意義，工程人員難以理解；實際需要的功能已改為直接設定。

**Migration**: 運轉狀態改由設備的「運轉狀態點位」指定；控制確認改由可控制點位的「實際值」指定；顯示與警報直接設定在點位上（`equipment-points`）。既有角色為「運轉回授」的點位遷移為所屬設備的運轉狀態點位。

### Requirement: 角色目錄

**Reason**: 不再使用角色，不需維護角色目錄。

**Migration**: 狀態文字、單位、小數位與警報直接設定在點位上；既有點位以其角色預設填入點位設定後移除角色目錄。

### Requirement: 顯示預設與覆寫

**Reason**: 沒有角色預設可沿用，顯示設定直接屬於點位。

**Migration**: 由 `equipment-points` 的「狀態文字與圖示」與「點位警報」取代；既有覆寫值與角色預設合併後寫入點位設定。

### Requirement: 指令與回授配對

**Reason**: 依角色自動配對回授不直觀，改為在可控制點位上直接指定。

**Migration**: 由 `equipment-points` 的「讀寫與實際值」取代；appsettings 的 `FeedbackPointId` 遷移為點位的實際值設定。

### Requirement: 設備點位編輯

**Reason**: 編輯改為以設備為主並從通訊位址分配，欄位不再有角色與手動訊號型別。

**Migration**: 由 `equipment-points` 的「設備點位編輯與立即生效」與「預覽真實讀值」取代，保留修訂號衝突與異動紀錄（修改立即生效，沒有發布前差異）。

### Requirement: 匯入點位語意

**Reason**: 匯入欄位改為設備、點位與通訊位址的分配資料，不再有角色欄位。

**Migration**: 由 `equipment-points` 的「匯入設備點位」取代；只含位址的舊格式仍由既有點位換址匯入處理。

### Requirement: 專案備份涵蓋點位語意

**Reason**: 備份內容改為設備、點位與通訊設定，不再有角色目錄。

**Migration**: 由 `equipment-points` 的「專案備份涵蓋設備點位」取代；舊版備份還原時將角色轉換為點位設定。
