import {
  connectionLabel,
  type ModbusConnection,
} from '@/features/communication';
import { homePageLabel } from '@/features/equipment';
import { hasPages } from '@/features/subsystems';
import { newTarget, type DeviceImportForm } from '../hooks/use-device-import';
import type { DeviceTemplate } from '../model/device-template';

/** 匯入到哪裡：連線、迴路、設備名稱與頁面。 */
export function ImportTargetFields({
  form,
  template,
  connections,
}: {
  form: DeviceImportForm;
  template: DeviceTemplate;
  connections: readonly ModbusConnection[];
}) {
  const {
    bacnet,
    target,
    setTarget,
    host,
    setHost,
    port,
    setPort,
    unitId,
    setUnitId,
    loops,
    setLoops,
    name,
    setName,
    pageId,
    setFloorId,
    pages,
  } = form;
  return (
    <>
      <span>連線</span>
      <div className="import-inline">
        {!bacnet && (
          <select
            aria-label="連線"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          >
            {connections.map((item) => (
              <option key={item.id} value={item.id}>
                {connectionLabel(item)}
              </option>
            ))}
            <option value={newTarget}>＋ 新的 Modbus TCP</option>
          </select>
        )}
        {(bacnet || target === newTarget) && (
          <>
            <input
              aria-label="IP"
              placeholder="IP，例如 192.168.3.243"
              value={host}
              onChange={(event) => setHost(event.target.value)}
            />
            <input
              aria-label="連接埠"
              inputMode="numeric"
              size={6}
              value={port}
              onChange={(event) => setPort(event.target.value)}
            />
          </>
        )}
        {!bacnet && (
          <label>
            Unit ID{' '}
            <input
              inputMode="numeric"
              size={4}
              value={unitId}
              onChange={(event) => setUnitId(event.target.value)}
            />
          </label>
        )}
      </div>

      <span>迴路</span>
      <div className="import-inline">
        <input
          aria-label="迴路"
          size={10}
          placeholder={`全部 1-${template.loops}`}
          value={loops}
          onChange={(event) => setLoops(event.target.value)}
        />
        <small className="hint">空白為全部，或 1-4、1,3,5</small>
      </div>

      <span>設備名稱</span>
      <div className="import-inline">
        <input
          aria-label="設備名稱"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <small className="hint">{'{n}'} 代換為迴路編號</small>
      </div>

      {hasPages(template.subsystemId) && (
        <>
          <span>頁面</span>
          <select
            aria-label="頁面"
            value={pageId}
            onChange={(event) => setFloorId(event.target.value)}
          >
            {pages.map((item, index) => (
              <option key={item.id} value={index === 0 ? '' : item.id}>
                {homePageLabel(item)}
              </option>
            ))}
          </select>
        </>
      )}
    </>
  );
}
