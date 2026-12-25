import { Link } from 'react-router';
import { siteInfo } from '@/features/equipment';
import type { DeviceImportForm } from '../hooks/use-device-import';

/** 選擇設定檔，並顯示型號摘要。 */
export function DeviceFileField({ form }: { form: DeviceImportForm }) {
  const site = siteInfo();
  const { file, template, bacnet, readFile } = form;
  return (
    <>
      <span>設定檔</span>
      <div>
        <label className="file-button">
          {file ? '換一個檔案…' : '選擇設定檔…'}
          <input
            type="file"
            accept=".json,application/json"
            onChange={(event) => {
              const picked = event.target.files?.[0];
              event.target.value = '';
              if (picked) void readFile(picked);
            }}
          />
        </label>
        {file && <strong> {file.name}</strong>}
        {template && (
          <p className="hint">
            {template.name}｜{bacnet ? 'BACnet/IP' : 'Modbus'}｜
            {site.subsystemName(template.subsystemId)}｜{template.loops}{' '}
            迴路，每迴路 {template.points.length} 點
          </p>
        )}
        {!file && (
          <p className="hint">
            沒有設定檔？到
            <Link to="/engineering/device-files">設定檔編輯器</Link>
            製作或下載範例。
          </p>
        )}
      </div>
    </>
  );
}
