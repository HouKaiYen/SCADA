# Tasks

## 1. 物件規則

- [x] 1.1 以 TDD 新增 `web/src/features/communication/model/bacnet.ts`：物件類型、寫法解析與顯示、範圍、匯入、設備驗證；擴充 `address.ts` 的模組、區段、`analog` 解碼、換址與來源限制。以 `npm --prefix web run test` 驗證規格情境。

## 2. ② 設備與物件

- [x] 2.1 以 `BacnetDevices.tsx` 取代唯讀列示，`AddressSection` 支援物件範圍與匯入，加入物件類型說明與示範資料（保留既有預覽設定）。在瀏覽器驗證新增、重複位址、加入範圍、貼上點表與刪除被拒。

## 3. ③ 分配

- [x] 3.1 位址挑選器、位址檢查、`PointEditor` 與圖控預覽支援 BACnet 物件。在瀏覽器驗證分配 AI、BI、MSV 與由 Modbus 換成 BACnet，並以 lint、typecheck、test、format 驗證。

## 4. 伺服器端

- [x] 4.1 BACnet 設備與物件的設定 API、驗證、權限與稽核，前端改接 API。以 `web/tests/api/` BDD 驗證規格情境，操作員 403 且資料不變；binary 物件的點位可設定訊號反向（與 Modbus 位元相同，套用於設備點位解碼）。
- [ ] 4.2 BACnet 寫入（優先權 8）接上設備控制入口，並提供交還設備自動控制（寫入 NULL）與卡片按鈕；擴充 `web/tests/api/bacnet-ip.mjs`、`bacnet-slave.mjs` 與 Vitest 驗證。
- [ ] 4.3 通訊狀態 API 納入 BACnet 設備（異常原因、開始時間、最近成功時間），讓操作員也看得到，並可停用與恢復；目前只有工程人員看得到由讀值品質彙總的狀態。
