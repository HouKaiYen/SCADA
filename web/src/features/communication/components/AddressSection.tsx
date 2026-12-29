import { useState } from 'react';
import { SegmentedTabs } from '@/shared/ui';
import {
  generateProtocolRange,
  generateRange,
  isBacnet,
  mergeAddresses,
  parseImport,
  sortAddresses,
  type AddressSource,
} from '../model/address';
import type { AddressUsage } from '../model/address-usage';
import { generateObjects, parseObjectImport } from '../model/bacnet';
import type { CommunicationData } from '../model/communication-data';
import { useModuleReadings } from './DiagnosticReadings';
import { ObjectRangeForm } from './ObjectRangeForm';
import { AddressImportForm } from './AddressImportForm';
import { AddressRangeForm } from './AddressRangeForm';
import { AddressTable } from './AddressTable';
import { ModuleTemplateImport } from './ModuleTemplateImport';
import './address.css';

type Method = 'range' | 'import' | 'template';

/** 模組的原始通訊位址清單（位元或 16 位元暫存器），或 BACnet 設備的物件清單。 */
export function AddressSection({
  module,
  data,
  usage,
  onChange,
  onReject,
}: {
  module: AddressSource;
  data: CommunicationData;
  /** 位址被點位使用的情形，由頁面提供 */
  usage: AddressUsage;
  onChange: (
    next: CommunicationData,
    message: string,
  ) => Promise<boolean> | void;
  /** 操作被拒，資料不變 */
  onReject: (message: string) => void;
}) {
  const [method, setMethod] = useState<Method>('range');
  const [error, setError] = useState('');
  const bacnet = isBacnet(module);
  const noun = bacnet ? '物件' : '位址';
  const addresses = sortAddresses(
    data.addresses.filter((item) => item.moduleId === module.id),
  );
  const raw = useModuleReadings(module.id, bacnet);

  function add(list: Parameters<typeof mergeAddresses>[1], extra = '') {
    const result = mergeAddresses(data.addresses, list, () =>
      crypto.randomUUID(),
    );
    setError('');
    onChange(
      { ...data, addresses: result.addresses },
      `「${module.name}」新增 ${result.added} 個${noun}` +
        (result.skipped ? `，略過 ${result.skipped} 個已存在的${noun}` : '') +
        extra +
        '。',
    );
  }

  return (
    <div className="address-panel">
      <SegmentedTabs
        tabs
        small
        label={`新增${noun}方式`}
        options={[
          { value: 'range', label: `加入${noun}範圍` },
          { value: 'import', label: '匯入 CSV／貼上' },
          { value: 'template', label: '套用設定檔' },
        ]}
        value={method}
        onChange={(next) => {
          setMethod(next);
          setError('');
        }}
      />
      <div className="address-method-body" role="tabpanel">
        {method === 'range' && bacnet && (
          <ObjectRangeForm
            onSubmit={(area, from, to, note) => {
              const result = generateObjects(module.id, area, from, to, note);
              if (result.ok) add(result.addresses);
              else setError(result.error);
            }}
          />
        )}
        {method === 'range' && !bacnet && (
          <AddressRangeForm
            onSubmit={(from, to, note, area) => {
              const result = area
                ? generateProtocolRange(module.id, area, from, to, note)
                : generateRange(module.id, from, to, note);
              if (result.ok) add(result.addresses);
              else setError(result.error);
            }}
          />
        )}
        {method === 'import' && (
          <AddressImportForm
            bacnet={bacnet}
            onSubmit={(text) => {
              const result = (bacnet ? parseObjectImport : parseImport)(
                module.id,
                text,
              );
              if (result.addresses.length === 0 && result.errors.length === 0) {
                setError('沒有可匯入的資料');
                return;
              }
              add(
                result.addresses,
                result.errors.length
                  ? `；${result.errors.length} 列有誤未匯入（${result.errors
                      .slice(0, 3)
                      .map((item) => `第 ${item.line} 列：${item.message}`)
                      .join('；')}${result.errors.length > 3 ? '…' : ''}）`
                  : '',
              );
            }}
          />
        )}
        {error && <p className="field-error">{error}</p>}
        {method === 'template' && (
          <ModuleTemplateImport
            module={module}
            data={data}
            onChange={onChange}
          />
        )}
      </div>

      <p className="hint address-read-hint">
        展開時讀取所有{noun}（含未使用）供試機對照，不存歷史、不計點位額度；
        {raw.readAt
          ? `上次讀取 ${new Date(raw.readAt).toLocaleTimeString('zh-TW', { hour12: false })}（值有變化時更新）`
          : raw.loading
            ? '讀取中…'
            : '尚未讀取'}
        {!bacnet && '。暫存器移過或按 Tab 可看各型別換算'}
        {raw.paused && '。同時展開超過 4 個模組，此表暫停即時更新'}
      </p>
      {raw.error && (
        <p className="field-error" role="alert">
          無法讀取原始值：{raw.error.message}{' '}
          <button type="button" className="link-button" onClick={raw.retry}>
            重試
          </button>
        </p>
      )}
      <AddressTable
        addresses={addresses}
        bacnet={bacnet}
        data={data}
        usage={usage}
        readings={raw.readings}
        onChange={onChange}
        onReject={onReject}
      />
    </div>
  );
}
