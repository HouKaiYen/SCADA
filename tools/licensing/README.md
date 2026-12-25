# 離線發證

授權綁定一支 USB 隨身碟。發證工具與私鑰只放在發證端的電腦，不隨軟體交付。

## 第一次：產生發證金鑰

```powershell
./New-LicenseKey.ps1 -PrivateKeyFile D:\issuer\scada-issuer.pem -PublicKeyFile D:\issuer\license-public-key.pem
```

1. 依提示設定密碼（至少 12 個字元）。私鑰或密碼遺失後就無法再簽發授權，請另外備份。
2. 把 `license-public-key.pem` 複製到 `src/Scada.Server/Modules/Licensing/`，提交並重新建置。公鑰會放進程式內，正式版本不能由設定更換。

## 簽發新的隨身碟

1. 把要交給客戶的隨身碟插在發證電腦。
2. 執行 `./Issue-License.ps1 -DriveLetter E: -PrivateKeyFile D:\issuer\scada-issuer.pem -PointLimit 100`，需要期限時加上 `-ExpiresOn 2027-06-30`（當天仍可使用）。
3. 隨身碟根目錄會有 `scada-license.json`。交給客戶插上後，系統會自動啟用。

沒有自身序號的隨身碟會被拒絕。出現序號重複的警告時請換一支。

## 增加點數或延長期限

1. 客戶在「軟體授權」頁選擇隨身碟並下載申請檔。
2. 執行 `./Issue-License.ps1 -RequestFile scada-license-request.json -OutputFile scada-license.json -PrivateKeyFile D:\issuer\scada-issuer.pem -PointLimit 200`。
3. 客戶在同一頁匯入新的授權檔，或放到隨身碟根目錄取代舊檔。

## 測試

偵錯版本可用 `Licensing__PublicKey` 指定測試公鑰、以 `Licensing__TestDrives` 指定用來代替隨身碟的資料夾。正式版本沒有這些設定。
