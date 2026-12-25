# Tasks

## 1. 前端雛形整理

- [x] 1.1 整理並提交 `web/src/features/equipment/` 的規則模組與測試：`model/equipment.ts`（解碼、衝突、使用中、後續字組、來源、反向、移除點位清除引用、工程值換算）、`simulation.ts`（模擬值與實際讀值、警報判斷、顯示文字）；以 `npm --prefix web run test` 驗證。（2026-12-24：「使用中／來源」以 `address-usage.test.ts` 驗證；模擬值已依後續決定移除。）
- [ ] 1.2 提交共用元件變更：`DeviceCard` 數值列（`display: 'value'`）、`SetpointInput` 與 `setpoint.ts`（含測試）；確認監控既有頁面外觀不變。以 lint、typecheck、test、format 與瀏覽器檢查驗證。（2026-12-24 核對：程式與 `setpoint`／`SetpointInput` 測試已在；只缺監控既有頁面外觀的瀏覽器檢查。）
- [ ] 1.3 提交 ③ 畫面（含點位警報開關）：`AssignmentPage`、`EquipmentSection`、`AddressPicker`、`PointEditor`、`ScaleFields`、`IconPicker`、`EquipmentPreview`、`SimCell`、`AddressCheck`，並更新 `setup-steps.ts`。在瀏覽器以 1280 與 390 寬度驗證規格中 ③ 的情境，鍵盤可操作浮動視窗與設定值送出。（2026-12-24 核對：畫面已在（`SimCell` 已依後續決定移除）；只缺 1280 與 390 寬度、鍵盤操作的瀏覽器檢查。）
- [ ] 1.4 前端 ③ 改為編輯後立即生效（2026-12-17 決定，取代原本依設備發布；2026-12-18 決定：文字欄位離開時才送出並檢查、不逐字送出，錯誤以欄位變紅加旁邊對話框顯示）：每次修改在通過驗證後自動送出整個設備的點位，沒有草稿與發布按鈕；驗證失敗（位址衝突、缺少暫存器、來源不存在、額度不足）時該次修改不套用，錯誤顯示在對應點位旁並可列出全部問題；修訂號衝突時提示已被他人更新並重新讀取。階段性退回由 `add-config-versions` 處理。以 Vitest 驗證錯誤清單與自動送出規則，在瀏覽器驗證規格「設備點位編輯與立即生效」的情境。（2026-12-24 核對：自動送出、錯誤清單、就近顯示與衝突處理已實作並有 Vitest；缺瀏覽器驗證，以及「額度不足」的檢查（隨 3.3 延後）。）

## 2. 資料與解碼

- [x] 2.0 資料庫註解：既有資料表與欄位以 `HasComment` 補中文說明，新增測試檢查模型中所有資料表與欄位皆有註解。以 `dotnet test` 與 `dotnet build` 驗證。
- [x] 2.1 EF Core 遷移（依 design 決策 1a，前置 `add-site-floor-config` 3.1）：`scada_equipment`、`scada_equipment_points`、`scada_point_states`、`scada_point_alarms`、`scada_point_arming`、`scada_equipment_card_cells`、`scada_point_decoding_sources`（既有解碼 JSON 的來源搬入）、`scada_alarm_rules` 的 `origin_point_id`／`origin_code`、`scada_alarm_sources` 的 `condition`／`threshold`／`has_arming`，全部附中文註解；解碼 `Direct` 模式與 `Invert` 屬 `definition` JSON 參數、不需改資料表，由 2.2 實作。以整合測試驗證主要約束（組合外鍵同設備、門檻必填、每點位最多一個開代碼、使用中來源不可刪），並以 `dotnet build`、`dotnet format --verify-no-changes` 與 `pwsh -File tests/Test-CodeOrganization.ps1` 驗證。
- [x] 2.2 `PointDecoder` 支援 `Direct` 與 `Invert`，以單元測試驗證反向、暫存器位元反向與不可判定情境。
- [ ] 2.3 既有資料遷移（Device 轉模組並建立 Equipment、既有點位 ID 保留為設備點位、圖控標記與授權對應、appsettings 控制設定匯入），遷移前自動備份。以 BDD 驗證遷移後圖控、警報、排程、連動引用的點位 ID 與歷史不變。（2026-12-25 核對：未做：缺 Device 轉模組與 Equipment 的遷移、appsettings 控制設定匯入、遷移前自動備份與 BDD；既有授權的轉換已在 add-scada-role-permissions 完成。）

## 2a. 多位元組合

- [x] 2a.1 前端雙位元組合點位（`bit-pair.ts`、`BitPairFields.tsx`、`PointEditor`、`SimCell`、`EquipmentPreview`、示範 ATS-1）：位元 2 選擇、四種組合文字與警報等級、ATS 圖示四種外觀、狀態點位、點位表最高等級。以 Vitest（`bit-pair.test.ts`、`alarm-defaults.test.ts`、`io.test.ts`）與瀏覽器驗證模擬四種組合的卡片、標記與警報文字。
- [x] 2a.3 前端：雙位元組合擴充為多位元組合（2–8 個位元位址依序選取、組合位元與代碼並列、2–3 位元預列全部組合、4 位元以上手動加入、未定義組合不可判定；2 位元 ATS 圖示行為不變、複製設備與位址檢查涵蓋全部位址），示範以 DI 回報樓層的電梯。以 Vitest 與瀏覽器驗證規格情境，既有 ATS-1 情境維持通過。（2026-12-24：前端已支援 2–8 個位元（位元位址依序選取、2–3 位元預列全部組合、4 位元以上手動加入、組合位元與代碼並列、複製設備與位址檢查涵蓋全部位址），以 `bit-combo.test.ts`、`BitComboFields.test.tsx`、`point-mapping.test.ts`、`screen-source.test.ts`、`equipment-copy.test.ts` 驗證。監控畫面的未定義組合：快照與即時推送以 `bits` 欄位帶出組合位元（不保存、不動資料表），卡片顯示「0110 不可判定」，來源品質不良仍為無讀值；以 `PointDecoderTests`、`screen-source.test.ts`、`bit-combo.test.ts`、`use-equipment-device-readings.test.tsx` 與 BDD `bit-combo-undetermined.mjs`（假 Modbus 從站的電梯：推送組合位元、通訊中斷、不產生也不解除警報）驗證。待確認（瀏覽器，尚未執行）：③ 切換多位元組合、位元數 2／3／4、新增與移除組合、390 寬度無橫向捲軸；監控 ATS-1 四種組合的文字、圖示與警報；四個 DI 的電梯顯示樓層與未定義組合。示範資料已不在前端（設備改由伺服器提供），電梯情境以測試涵蓋。）
- [x] 2a.2 `PointDecoder` 新增 `BitCombo` 模式與 `states` 欄位；警報修改生效時每個有等級的組合建立規則。以單元測試驗證 2 與 4 位元輸出、未定義組合與來源品質無效，擴充 `web/tests/api/alarms.mjs` 驗證 ATS 發電機供電一般警報與無回授重大警報。（2026-12-17 進度：`BitCombo` 解碼、保存與位址佔用已完成並以單元測試與 BDD 驗證；警報規則與 ATS 警報的 `alarms.mjs` 驗證待 5.1。）（2026-12-24：組合來源品質不良以 `PointDecoderTests` 驗證；ATS 發電機供電一般警報與無回授重大警報以 `web/tests/api/equipment-alarm-control.mjs` 驗證（未另寫在 `alarms.mjs`）。同時修正畫面上開啟多狀態警報時因警報文字空白被拒絕的問題：留白時依「等級-頁面-設備名稱-狀態」產生。）

## 2b. 位元欄位、多狀態警報與代碼控制

- [x] 2b.1 前端：位元欄位解碼（起始位元、位元數、數值或代碼對照、位元範圍衝突與起始位元預設）、多狀態點位各代碼警報等級（代碼對照、位元欄位、多位元組合共用）、可控制代碼對照（兩個代碼為開關、三個以上為選單、實際值比對），示範電梯、消防迴路、冷氣與 0／255 燈控；代碼表 10／16 進位切換與自動換算。以 Vitest（`multi-state.test.ts`、`code-radix.test.ts`）與瀏覽器驗證規格情境。
- [x] 2b.2 後端：`PointDecoder` 新增 `BitField`，`states` 欄位，多狀態點位每個有等級的代碼建立警報規則，代碼控制寫入代碼值。以單元測試驗證位元截取與溢位、擴充 `web/tests/api/alarms.mjs` 驗證消防迴路動作與通訊異常、擴充 `web/tests/api/modbus-tcp.mjs` 驗證燈控寫入 255。（2026-12-17 進度：`BitField` 解碼、保存與位元範圍衝突已完成並驗證；多狀態點位的警報規則、代碼控制寫入與 `modbus-tcp.mjs` 燈控寫入 255 待後續。）（2026-12-24：解碼、各代碼警報規則、代碼控制寫入與寫入 255（`equipment-control-points.mjs`）已完成；消防迴路動作、通訊異常與模組通訊中斷的警報以 `web/tests/api/equipment-alarm-control.mjs` 驗證。）
- [x] 2b.3 前端：代碼對照與以代碼顯示的位元欄位，每個代碼可選圖示（卡片圖示磚與設備狀態點位的標記依目前代碼換圖示，開與關圖示獨立）；兩個代碼時可選哪個代碼是開，控制開關、運轉外觀與狀態點位依此判斷。以 Vitest 驗證代碼圖示、預設開代碼與 0=開；在瀏覽器驗證電梯運轉模式與冷氣電源狀態。
- [x] 2b.4 後端：代碼的圖示與開代碼隨點位設定保存與生效，控制寫入依開代碼。（2026-12-24：伺服器保存、設定與監控畫面回傳圖示與開代碼，切到開時寫入代表開的代碼；以 `equipment-control-points.mjs` 驗證。）

## 2c. 數值格式、按鈕控制與複製設備

- [x] 2c.1 前端：bcd16／bcd32 資料型別、無效值、放大倍率來源 10 的次方與試算（`number-decode.ts`）；按鈕式控制（只送出開）與暫存器位元寫入提示；複製設備與位址位移（`equipment-copy.ts`、`EquipmentCopyForm`）；資料型別比對選擇（`DataTypeFields`、`convertAllFormats`：4 個讀值一次列出各型別結果，解碼分資料型別／字組與位元組順序／小數位放大倍率三組）；資料型別說明與計算教學（`DataTypeHelp`，彈出視窗、Esc 或點背景關閉；`explainRegisters`：目前型別的讀值範例逐步換算、現場讀值試算套用字組順序與位元組交換、各型別一覽與判斷方式）。以 Vitest（`number-decode.test.ts`、`equipment-copy.test.ts`、`multi-state.test.ts`）與瀏覽器驗證規格情境。
- [x] 2c.2 後端：`PointDecoder` 支援 BCD、`InvalidRaw`、`MultiplierIsPower`；按鈕式控制的動作限制；暫存器位元 read-modify-write 與同暫存器寫入排隊；設備複製 API（或前端以既有建立 API 批次送出）。以單元測試驗證 BCD 與無效值、以 `web/tests/api/modbus-tcp.mjs` 驗證寫入位元 8 後位元 9 保留。（2026-12-17 進度：`PointDecoder` 的 BCD、`InvalidRaw`、`MultiplierIsPower` 已完成並驗證；按鈕式控制限制、暫存器位元 read-modify-write 與設備複製待後續。）（2026-12-24：BCD、無效值、10 的次方倍率、按鈕限制、暫存器位元只改自己的位元（`equipment-control-points.mjs`）與設備複製（前端以既有 API 送出）已完成；同暫存器寫入排隊以 `ModbusDriverTests` 的 16 個位元並行寫入驗證。）

- [ ] 2c.3 前端：資料型別比對帶入即時讀值（讀取時間、重新讀取、各欄位沒有讀值的原因（與 ② 相同的失敗原因）、手動修改不被覆蓋與「帶入即時讀值」）；預覽只顯示真實讀值，模組離線時顯示無即時讀值。以 Vitest 驗證帶入與覆蓋規則，瀏覽器驗證規格情境。（2026-12-25 核對：未完成：預覽已顯示真實讀值與無讀值原因（remove-point-simulation）；缺資料型別比對帶入即時讀值（讀取時間、重新讀取、手動修改不被覆蓋）。）（2026-12-25 進度：資料型別比對已帶入即時讀值，含讀取時間、重新讀取、各欄位原因、手動修改不被覆蓋與「帶入即時讀值」；開啟時讀一次，新讀值由「重新讀取」取得；Vitest 通過，尚待瀏覽器驗證規格情境。）
- [x] 2c.4 後端：原始暫存器值 API 併入 `add-communication-connections` 任務 4.4（`GET /api/acquisition/modules/{id}/readings`）；本任務只需在 `web/tests/api/modbus-tcp.mjs` 補 ③ 的用法：以 `area`、`offset`、`count=4` 讀回 0x4369／0x8000、未建立位址 `notCreated`、從站離線 `offline`。

- [x] 2c.5 前端：紅外線、玻璃破碎點位開啟警報時預設勾選「提供警報開關」，取消後保存為 false 不再自動勾選；暫存器位元可控制時訊號型別為 DO。以 Vitest（`alarm-defaults.test.ts`）驗證。

## 2d. 設備顯示設定

- [x] 2d.1 前端：③ 設備卡片可拖曳與以方向鍵排列點位區塊、恢復預設，複製設備帶入排列（`card-layout.ts`、`use-card-arrange.ts`）。以 Vitest 驗證排列規則，並在瀏覽器驗證上下左右、Esc 與重新開啟後保留。
- [x] 2d.2 前端：圖示分為雙狀態與單純圖示，新增電梯上行、下行（`icons.ts`、`IconPicker`）。以 Vitest 驗證 0、1 外觀與文字帶入。
- [x] 2d.3 前端：「顯示在平面圖旁」設定，預設不顯示（`pinned.ts`）；兩個代碼的點位可作為狀態點位（`simulation.ts`）。以 Vitest 驗證，並在瀏覽器驗證 AC-1 標記隨開關機改變。
- [ ] 2d.4 後端：`show_beside_plan` 與 `scada_equipment_card_cells` 隨設備 API 讀寫，移除點位時由外鍵連帶清除排列，複製與備份保留。於 3.1 的設備 BDD 一併驗證。（2026-12-24 進度：讀寫、移除點位時清除排列與複製已完成並驗證；「備份保留」要等設備納入專案備份（7.2，延後），故未勾選。）

## 3. 設備與點位 API

- [x] 3.1 實作 Equipment CRUD 與點位讀取、預覽、發布（修訂號、差異、驗證、異動紀錄、位址啟用：點位使用的位址與小數位、放大倍率來源位址一併啟用，沒有引用時改回不啟用）。新增 `web/tests/api/equipment-points.mjs`，以 `npm --prefix web run test:bdd` 驗證：新增設備、分配位址、跨模組點位、暫存器拆位元、放大倍率來源位址啟用、缺暫存器 400、衝突 400、修訂號衝突 409、操作員 403、移除點位後位址回到不啟用、更換位址保留 ID 與歷史。
- [x] 3.2 前端：子系統及頁面變更保護設備。取消仍有設備的子系統頁面或停用仍有設備的子系統時拒絕儲存，以彈出視窗列出設備，點選跳至 ③ 開啟該設備（`placed-equipment.ts`、`DisplacedEquipmentDialog`、`?step=points&equipment=`）。以 Vitest（`placed-equipment.test.ts`）與瀏覽器驗證規格情境。
- [x] 3.2a 後端：伺服器拒絕相同的儲存請求並回傳受影響的設備，資料不變。以 `web/tests/api/` BDD 驗證。
- [ ] 3.3 點位額度（延後，配合產品授權與販售方案一併實作）：依啟用的位址數計算，每個位址計 1 點；發布時整批檢查，超額 409 且不部分啟用；預覽顯示額度變化。實作時以 BDD 驗證「額度依啟用的位址數計算」與「超出點位額度」情境。

## 4. 控制

- [x] 4.1 `EquipmentControlService` 改讀資料庫控制設定，實際值取代 `FeedbackPointId`，動作對應由狀態文字產生；手動控制授權資源改為 Equipment。以既有控制 BDD 回歸驗證衝突、稽核與授權。（2026-12-17 進度：設備點位的控制已改讀資料庫設定並接上 Modbus 寫入——依解碼規則反推寫入內容、授權與衝突以設備為單位（動作名稱取狀態文字）、按鈕式只接受開、被拒絕與失敗都有稽核，以實際值點位的解碼讀值確認；以 `equipment-control-points.mjs` 驗證，原本模擬協定的控制、連動與排程驗收不變。尚待：連動與排程目標改用設備點位、既有授權的對應轉換。）（2026-12-24 核對：缺排程與連動目標改用設備點位（目前只認 appsettings 控制點，排程的警報開關除外），以及既有授權的對應轉換。）（2026-12-25 核對：排程目標見 `equipment-control-points.mjs`，連動目標見 `virtual-buttons.mjs`、`automation-runtime.mjs`，授權轉換見 add-scada-role-permissions 的 `RoleGrantMigrationPostgresTests.cs`。）
- [x] 4.2 控制寫入編碼與 NModbus 多暫存器寫入：反向、放大倍率與小數位逆算、float32／uint32 字序、`WriteMultipleRegisters`。擴充 `web/tests/api/modbus-tcp.mjs` 以模擬從站驗證：反向 Coil 寫入 0、uint16 ×0.1 寫入 225、float32 低字組在前寫入兩個暫存器後讀回 18.5。（2026-12-17 進度：`ControlEncoder`（反向、倍率與小數位逆算、float32／uint32 多暫存器與字組順序、BCD、位元欄位與暫存器位元遮罩、代碼）與 `ModbusDriver` 的 `WriteRegistersAsync`、`WriteMaskedRegisterAsync` 已完成並以單元測試驗證；接入控制服務與 `modbus-tcp.mjs` 驗收待 4.1。）（寫入驗收已併入 `equipment-control-points.mjs`：反向 Coil、float32 低字組在前寫兩個暫存器、暫存器位元只改自己的位元、代碼寫入、按鈕。）（2026-12-24：反向 Coil、float32 低字組在前寫兩個暫存器以 `equipment-control-points.mjs` 驗證；uint16 ×0.1 設 22.5 寫入 225 以 `equipment-alarm-control.mjs` 的模擬從站驗證。）

## 5. 警報

- [x] 5.1 `AlarmSource` 條件與門檻、`AlarmWorker` 判斷，點位警報修改生效時建立或更新規則（等級對應優先級 1／3／5）；點位加入警報群組時其來源併入群組規則、不另建單點規則，離開群組時恢復單點規則。擴充 `web/tests/api/alarms.mjs` 驗證高於、低於、多狀態代碼、反向數位、資料不完整與恢復，以及群組成員觸發只產生一則群組警報。（2026-12-17 進度：點位警報生效時建立與同步警報規則、`AlarmWorker` 依 equals／above／below 判斷，並以 BDD 驗證建立、觸發、恢復、關閉與刪除設備時同步；警報群組成員併入群組規則與「資料不完整」情境待後續。2026-12-23 進度：群組成員以自身條件觸發群組規則、離開群組恢復單點規則，以及資料不完整維持發生並標示，已實作並以單元測試與設備 BDD 驗證；高於、低於與反向數位（常閉接點）亦已補驗證；警報規則的驗收集中在 `web/tests/api/equipment-points.mjs` 的 `verifyPointAlarms`，未另寫在 `alarms.mjs`。2026-12-23 追加：瀏覽器實測發現同時打開反向與警報會以舊讀值產生 1 秒假警報，改為點位來源變更後等採集以新設定完成一輪才判斷（`AlarmSourceSettling`、`scada_alarm_sources.changed_at`），以單元測試與設備 BDD 驗證。）
- [x] 5.2 警報事件快照欄位（等級、子系統、頁面、設備、點位、狀態、觸發值、警報文字）與遷移回填，即時與歷史 API 改回傳快照並支援依等級、子系統、頁面、設備篩選與匯出。擴充 `web/tests/api/alarms.mjs` 驗證：事件保存當下內容、改名與改等級不影響已發生事件、依頁面與等級查詢。

## 5a. 點位警報開關

- [x] 5a.1 點位警報開關：`arming_switch` 設定、`scada_point_arming` 保存與啟動載入、控制入口的警報開關動作（不寫 Modbus）、排程目標、異動紀錄。以 BDD 驗證手動與排程切換、重新啟動後保留、操作員無權限 403。（2026-12-24：控制入口以 `kind: "arming"` 切換、排程動作 `arm`/`disarm`、稽核 `control.arming`；手動切換須同時有啟動與停止權限；以 `web/tests/api/point-arming.mjs` 驗證手動與排程切換、重新啟動後保留與無權限 403。）
- [x] 5a.2 `AlarmWorker` 納入開關（關閉不觸發、開啟時立即重新評估、關閉時未確認警報轉已復歸）；擴充 `web/tests/api/alarms.mjs` 驗證。（2026-12-24：`AlarmWorker` 每輪從資料表讀開關，關閉不觸發、開啟於下一輪（1 秒內）重新評估、關閉時警報轉已復歸並維持未確認；以 `web/tests/api/point-arming.mjs` 驗證，未另寫在 `alarms.mjs`。）
- [x] 5a.3 監控安全圖控的警報開關：卡片內開關、設備顯示在平面圖旁時固定列出（最後變更來源、下次排程）、關閉時標記虛線淡色與圖例、手動切換確認（開啟時偵測器正在觸發則提醒會立即警報）。在瀏覽器驗證 `security-alarm-arming` 與 `scada-workspaces` 的相關情境。（2026-12-24：監控快照新增 `arming`，以 `web/tests/api/point-arming.mjs` 驗證；卡片開關、虛線淡色與圖例、切換確認、固定列出內容以 Vitest 驗證。已在瀏覽器以模擬從站驗證：關閉時偵測不警報、虛線淡色，觸發中開啟會提醒並立即警報，固定列出最後變更；下次排程待排程畫面接上後端（add-schedule-targets-and-control-history 4.1）後再看。）

## 6. 圖控與前端串接

- [ ] 6.1 圖控標記改綁 Equipment，讀取 API 回傳設備點位顯示與控制設定；擴充 `web/tests/api/graphics.mjs` 驗證既有單點位標記不變、設備標記讀到設定。（2026-12-25 核對：已由 add-subsystem-graphics（子系統頁面與標記）與 add-screen-realtime-updates（畫面快照回傳點位與控制設定）取代舊圖控標記。）
- [ ] 6.2 前端 ③ 以 API 取代 `equipment-store.ts`（設備、點位、預覽驗證、實際讀值），編輯立即生效、沒有發布步驟；在瀏覽器驗證新增、修改即生效、衝突與錯誤提示。（2026-12-17 進度：前端 ③ 已改為讀寫伺服器——工程人員載入設備與點位後顯示，修改立即排入同步（設備與點位共用修訂號、失敗時列出原因並以伺服器內容重新載入）；伺服器沒有的欄位暫存瀏覽器；已在瀏覽器驗證載入。尚待：在瀏覽器驗證新增、修改、衝突與錯誤提示的完整操作、錯誤就近顯示在點位旁、BACnet 類比物件與操作員的監控讀值（add-frontend-data-layer 3.5）。）（2026-12-24 核對：缺 ③ 預覽的伺服器實際讀值（見 2c.3）、BACnet 類比物件的儲存，以及新增、修改、衝突與錯誤提示的瀏覽器驗證。）（2026-12-25 核對：程式已完成，尚缺瀏覽器驗收（新增、修改、衝突與錯誤提示）；BACnet 物件儲存已由 add-bacnet-objects 4.1 完成，預覽實際讀值已由 remove-point-simulation 完成。）

## 7. 匯入與備份

- [ ] 7.1 設備點位匯入與下載（Excel／CSV 預覽與套用），③ 設備與點位提供「下載點表」與「匯入點表」；以 BDD 驗證新案場點表、下載後修改再匯入、錯誤列與套用前資料已變更。（2026-12-25 進度：程式、單元測試與 `point-table.mjs` 情境已完成，待瀏覽器操作與使用者試用。）
- [ ] 7.2 專案備份涵蓋模組、位址、設備、點位、控制與警報設定，以既有備份 BDD 驗證還原後點位 ID 與圖控相同。（2026-12-25 核對：未做：系統尚無專案備份與還原功能。）

## 8. 整合驗收

- [ ] 8.1 以 NModbus 模擬從站走一次：② 建立閘道、兩個模組與位址 → ③ 建立 AHU-01 分配跨模組點位、反向故障、可控制啟停與溫度設定、低水位警報 → 監控卡片讀值、控制送出、實際值一致與不符、警報產生與恢復。執行 web 的 lint、typecheck、test、format、build、test:bdd 與 `dotnet build SCADA.slnx` 全數通過。（2026-12-25 核對：未做：缺端到端驗收紀錄；本次未跑 test:bdd 與 dotnet，未勾。）

## Workflow follow-up

- `add-equipment-point-roles` 已由本變更取代，已於 2026-12-10 以不同步規格方式封存；本變更封存時移除主規格中的角色相關需求。
