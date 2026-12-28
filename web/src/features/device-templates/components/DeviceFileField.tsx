import { Link } from 'react-router';
import { siteInfo } from '@/features/equipment';
import type { DeviceImportForm } from '../hooks/use-device-import';
import { sampleTemplates } from '../model/device-file-samples';

/** 選擇內建設定檔或電腦中的檔案，並顯示型號摘要。 */
export function DeviceFileField({ form }: { form: DeviceImportForm }) {
  const site = siteInfo();
  const { file, template, bacnet, readFile, choose } = form;
  const builtIn = sampleTemplates.find((item) => item === template);
  return (
    <>
      <span>設定檔</span>
      <div>
        <div className="import-inline">
          <select
            aria-label="內建設定檔"
            value={builtIn?.id ?? ''}
            onChange={(event) => {
              const picked = sampleTemplates.find(
                (item) => item.id === event.target.value,
              );
              if (picked) choose(picked);
            }}
          >
            <option value="" disabled>
              選擇內建設定檔…
            </option>
            {sampleTemplates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <label className="file-button">
            從電腦選檔案…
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
          {file?.name && <strong>{file.name}</strong>}
        </div>
        {template && (
          <p className="hint">
            {template.name}｜{bacnet ? 'BACnet/IP' : 'Modbus'}｜
            {site.subsystemName(template.subsystemId)}｜{template.loops}{' '}
            迴路，每迴路 {template.points.length} 點
          </p>
        )}
        {builtIn && (
          <p className="hint">
            內建設定檔是範例，匯入前請先核對設備手冊的位址；不同時到設定檔編輯器載入後修改。
          </p>
        )}
        {!file && (
          <p className="hint">
            沒有適合的設定檔？到
            <Link to="/engineering/device-files">設定檔編輯器</Link>
            製作或下載範例。
          </p>
        )}
      </div>
    </>
  );
}
