## 1. 錯誤修正（各自一筆提交，先有失敗測試）

- [x] 1.1 匯入整批存檔後才通知警報復歸；測試預覽不通知、套用後通知
- [x] 1.2 畫面點位清單查詢途中失效時不存回快取
- [x] 1.3 虛擬按鍵改類型與狀態清除在同一次存檔生效
- [x] 1.4 控制紀錄顯示「需量卸載」
- [x] 1.5 通訊位址備註離開欄位才儲存
- [x] 1.6 能源卡片順序衝突時顯示最新順序
- [x] 1.7 新增 `use-revision-draft`，虛擬電表、需量卸載、電價使用；照明、可靠度與影像來源保留儲存途中的修改
- [x] 1.8 連線的通訊狀態計入「部分中斷」的模組
- [x] 1.9 複製設備時先檢查同頁重名，保留已填內容
- [x] 1.10 一筆控制寫入出錯時記為寫入失敗，不影響同時受理的其他命令

## 2. 後端共用對照（先完成，供後續引用）

- [x] 2.1 警報等級的名稱、優先序與排序合併到 `Points/AlarmLevels`
- [x] 2.2 子系統清單移到 `Site/SubsystemCatalog`

## 3. 後端職責整理

- [x] 3.1 Alarms、Realtime：連動與需量警報共用產生與復歸；判斷規則移出 `AlarmWorker`；推送的可見範圍移到 Alarms
- [x] 3.2 Accounts、Audit、EditLocks：登入流程、工作階段檢查、匯出稽核、編輯鎖取得移出 Controller 與註冊檔
- [x] 3.3 Communication、Sampling：Modbus 位址解析規則、讀值判斷獨立
- [x] 3.4 DataImport、ConfigVersions：待套用匯入、補建位址共用；專案檔匯入獨立
- [x] 3.5 Site、Equipment、Graphics、Cameras：平面圖可見判斷、照明設定讀寫、圖控版面檢查、攝影機預覽流程
- [x] 3.6 EquipmentControl、Energy：模擬點位檢查、排程定義與回應、虛擬按鍵狀態、電表對象名稱

## 4. 前端職責整理

- [x] 4.1 帳號、登入：權限相依、密碼長度規則各一份
- [x] 4.2 設備、案場、通訊、授權：規則移到 `model/`；案場設定區塊移到 `features/site`；設備儲存流程共用
- [x] 4.3 警報、紀錄：警報提醒的同步與聲音分開；「載入更早」共用
- [x] 4.4 能源、連動、排程：電費比較、可控設備篩選、節點規則移到 `model/`；寫入流程共用
- [x] 4.5 圖控、照明、點位總表、版本：儲存失敗說明一份；內容計算移到 `model/`；版本頁拆分

## 5. 合併過度拆分的類別

- [x] 5.1 規格與程式碼規範寫明何時才拆
- [ ] 5.2 Alarms、Audit、Accounts、Realtime、Screens、Sampling、PointTrends、Reports、Points：合併小類別，內部檔案收進子資料夾
- [ ] 5.3 Communication、DataImport、ConfigVersions、Site、Equipment、Graphics、Cameras、Licensing：合併小類別，內部檔案收進子資料夾
- [ ] 5.4 EquipmentControl、Energy、Reliability：合併小類別與 Controller

## 6. 驗證

- [x] 6.1 `docs/development/code-organization.md` 補上檔案職責
- [ ] 6.2 後端全部測試、分層檢查、格式與結構檢查通過，沒有待產生的資料庫變更
- [x] 6.3 前端測試、型別、lint 與建置通過
- [ ] 6.4 整合測試通過，並在瀏覽器確認備註輸入與卡片排序
