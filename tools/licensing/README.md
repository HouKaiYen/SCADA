# 離線發證

1. 使用 SCADA 管理員工作階段，從 `GET /api/licensing/request` 下載案場主機的申請檔。
2. 在獨立的發證環境執行 `pwsh -File Issue-License.ps1 -RequestFile request.json -PrivateKeyFile issuer.pem -PointLimit 100 -OutputFile license.json`。發證私鑰使用至少 3072 位元的 RSA PEM，應由發證環境保管。
3. 案場服務以 `Licensing__PublicKey` 配置同一對金鑰的 SPKI 公鑰 PEM。將授權 JSON 以 `application/json` 送至 `POST /api/licensing/import`，再透過 `GET /api/licensing/status` 確認結果。
4. 增額時可用同一台主機的申請檔重新簽發。換機時以新主機下載的申請檔重新簽發。

發證腳本與私鑰由發證端保管。部署端只需要驗證公鑰。Windows 主機識別由系統的 MachineGuid 雜湊衍生。非 Windows 的自動化測試環境使用 machine-id。
