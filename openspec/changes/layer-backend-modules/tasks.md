## 1. 檢查與規範

- [x] 1.1 加入分層測試與對外入口測試，並列出目前的反向呼叫、互相呼叫與直接使用內部型別；清單外的違反、已解決仍列著的項目及未列層級的模組都會失敗。
- [x] 1.2 `docs/development/code-organization.md` 寫明分層、對外入口與處理原則。
- [x] 1.3 角色與訪客權限移到 Accounts 最上層。

## 2. 拆開 Acquisition

- [x] 2.1 解碼、讀值與讀值紀錄移入 Points。
- [x] 2.2 Modbus 與 BACnet 移為 Communication，去除對取樣與通訊狀態的引用。
- [x] 2.3 取樣、設備匯入與點表、通訊狀態各自獨立，移除 Acquisition。

## 3. 其他模組的反向與互相呼叫

- [x] 3.1 共用基礎：Accounts、Audit、Licensing、Realtime。
- [x] 3.2 案場與設備：Site、Equipment。
- [x] 3.3 業務功能：Alarms、EquipmentControl、Energy、Graphics、Cameras。
- [x] 3.4 Licensing、Reliability、Site、Realtime 最上層的內部檔案移入功能子資料夾；讀取資料庫的 Rules 改以用途命名。

## 4. 驗證

- [ ] 4.1 清單為空並移除；後端、整合與前端測試、格式及規格檢查通過，介面文件網址不變，沒有待產生的遷移。
