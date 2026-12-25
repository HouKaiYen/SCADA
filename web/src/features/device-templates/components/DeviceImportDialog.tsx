import { Link } from 'react-router';
import { useEffect, useId, useRef, useState } from 'react';
import { allMessages } from '@/shared/api';
import { importDevices } from '../api/device-import-source';
import {
  planDeviceImport,
  readRequests,
  toImportRow,
  type DeviceTemplate,
} from '../model/device-template';
import { parseTemplateFile } from '../model/device-template-file';
import { type EquipmentData, siteInfo } from '@/features/equipment';
import { homePageLabel } from '@/features/equipment';
import { hasPages } from '@/features/subsystems';
import {
  connectionLabel,
  type ModbusConnection,
} from '@/features/communication';

const newTarget = 'new';

/**
 * 匯入設備：選設備設定檔、連線（現有或新的 IP）、Unit ID 與迴路，
 * 一次建立連線、通訊模組與位址，以及 ③ 每個迴路的設備與點位。
 */
export function DeviceImportDialog({
  connections,
  data,
  onImported,
  onCancel,
}: {
  connections: readonly ModbusConnection[];
  data: EquipmentData;
  /** 伺服器匯入成功後通知，由呼叫端重新讀取 */
  onImported: (message: string) => void;
  onCancel: () => void;
}) {
  const site = siteInfo();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [file, setFile] = useState<{
    name: string;
    template?: DeviceTemplate;
    problems: readonly string[];
  }>();
  const template = file?.template;
  const bacnet = template?.protocol === 'bacnet';
  const [target, setTarget] = useState(connections[0]?.id ?? newTarget);
  const [host, setHost] = useState('');
  const [port, setPort] = useState('502');
  const [unitId, setUnitId] = useState('1');
  const [loops, setLoops] = useState('');
  const [name, setName] = useState('');
  const [pageId, setFloorId] = useState('');
  const pages = template ? site.homePagesOf(template.subsystemId) : [];
  // 伺服器拒絕的原因；改了任何欄位就清掉
  const [rejected, setRejected] = useState<readonly string[]>([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function readFile(picked: File) {
    const parsed = parseTemplateFile(await picked.text(), () =>
      crypto.randomUUID(),
    );
    if (!parsed.ok) {
      setFile({ name: picked.name, problems: parsed.problems });
      return;
    }
    const next = parsed.template;
    setFile({ name: picked.name, template: next, problems: [] });
    setName(next.loops > 1 ? `${next.name}-L{n}` : next.name);
    setLoops('');
    setFloorId('');
    if (next.protocol === 'bacnet') {
      setTarget(newTarget);
      setPort('47808');
    } else if (port === '47808') setPort('502');
  }

  const connection = connections.find((item) => item.id === target);
  const fields = {
    template,
    host: bacnet
      ? host
      : connection
        ? connection.transport === 'tcp'
          ? connection.host
          : connection.serialPort
        : host,
    port:
      bacnet || !connection
        ? port
        : connection.transport === 'tcp'
          ? String(connection.port)
          : '',
    unitId: bacnet ? '' : unitId,
    loops,
    name,
    floor: pageId,
  };
  const checked = toImportRow(1, fields);
  const plan =
    'row' in checked
      ? planDeviceImport([checked.row], connections, data, site)[0]
      : undefined;
  const problems = [
    ...(file?.problems ?? []),
    ...('problems' in checked ? checked.problems : (plan?.problems ?? [])),
  ];
  const points = plan?.equipment.flatMap((item) =>
    item.points.map(({ template: point, offset }) => ({
      area: point.area,
      offset,
    })),
  );
  const requests = plan && points && readRequests(points, plan.row.template);

  async function submit() {
    if (!plan || problems.length > 0 || sending) return;
    setSending(true);
    setRejected([]);
    try {
      const summary = await importDevices(plan, connections, data);
      onImported(
        `已匯入「${plan.row.template.name}」：${summary.equipment} 台設備、${summary.points} 個點位` +
          (summary.connections ? `，新增連線 ${plan.row.host}` : '') +
          (bacnet && summary.modules
            ? `，新增 BACnet 設備 ${plan.row.host}`
            : '') +
          `。${bacnet ? '物件' : '通訊位址'}已建立，設備可在 ③ 調整。`,
      );
    } catch (error) {
      setRejected(allMessages(error).map(({ message }) => message));
      setSending(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="icon-dialog device-import-dialog"
      aria-labelledby={titleId}
      onClose={onCancel}
    >
      <form
        className="icon-dialog-body"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        onChange={() => setRejected([])}
      >
        <header className="icon-dialog-head">
          <h3 id={titleId}>匯入設備</h3>
        </header>

        <div className="import-grid">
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

          {template && (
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
          )}
        </div>

        {(problems.length > 0 && file) || rejected.length > 0 ? (
          <ul className="import-problems">
            {[...problems, ...rejected].map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : (
          plan &&
          requests && (
            <p className="import-summary">
              將建立：
              {plan.connection?.kind === 'new' && `連線 ${plan.row.host}、`}
              {plan.module.kind === 'new'
                ? bacnet
                  ? `BACnet 設備 ${plan.row.host}、`
                  : `模組 Unit ${plan.row.unitId}、`
                : `（沿用既有${bacnet ? ' BACnet 設備' : '模組'}）`}
              {plan.equipment.length} 台設備（{plan.equipment[0]?.name}
              {plan.equipment.length > 1 && ` … ${plan.equipment.at(-1)?.name}`}
              ）、
              {plan.equipment.reduce(
                (sum, item) => sum + item.points.length,
                0,
              )}{' '}
              個點位。每輪讀取
              {bacnet
                ? ` ${requests.single} 個物件`
                : ` ${requests.batch} 次（逐點 ${requests.single}）`}
              。
            </p>
          )
        )}

        <div className="connection-actions">
          <button
            className="primary"
            disabled={!plan || problems.length > 0 || sending}
          >
            {plan ? `匯入 ${plan.equipment.length} 台設備` : '匯入'}
          </button>
          <button type="button" onClick={() => dialog.current?.close()}>
            取消
          </button>
        </div>
      </form>
    </dialog>
  );
}
