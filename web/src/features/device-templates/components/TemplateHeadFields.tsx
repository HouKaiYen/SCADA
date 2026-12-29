import { energySubsystem } from '@/features/equipment';
import { subsystems } from '@/features/subsystems';
import {
  maxCoilBlock,
  maxRegisterBlock,
  type DeviceTemplate,
} from '../model/device-template';
import { NumberInput } from './NumberInput';

/** 設定檔的基本設定與讀取區塊。 */
export function TemplateHeadFields({
  value: draft,
  onPatch,
}: {
  value: DeviceTemplate;
  onPatch: (patch: Partial<DeviceTemplate>) => void;
}) {
  const modbus = draft.protocol === 'modbus';
  return (
    <div className="template-head">
      <label>
        <span>型號名稱</span>
        <input
          value={draft.name}
          onChange={(event) => onPatch({ name: event.target.value })}
        />
      </label>
      <label>
        <span>協定</span>
        <select
          value={draft.protocol}
          onChange={(event) => {
            const protocol = event.target.value as DeviceTemplate['protocol'];
            // 協定不同的區段無法沿用，換協定時清空點位表
            if (protocol !== draft.protocol) onPatch({ protocol, points: [] });
          }}
        >
          <option value="modbus">Modbus</option>
          <option value="bacnet">BACnet/IP</option>
        </select>
      </label>
      <label>
        <span>子系統</span>
        <select
          value={draft.subsystemId}
          onChange={(event) => onPatch({ subsystemId: event.target.value })}
        >
          {subsystems.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      {draft.subsystemId === energySubsystem && (
        <label>
          <span>表類型</span>
          <select
            value={draft.meterKind ?? 'electric'}
            onChange={(event) =>
              onPatch({
                meterKind: event.target.value as DeviceTemplate['meterKind'],
              })
            }
          >
            <option value="electric">電表</option>
            <option value="water">水表</option>
          </select>
        </label>
      )}
      <label>
        <span>迴路數</span>
        <NumberInput
          label="迴路數"
          value={draft.loops}
          width={3}
          onChange={(loops) => onPatch({ loops })}
        />
      </label>
      <label>
        <span>{modbus ? '迴路位址間距' : '迴路物件編號間距'}</span>
        <NumberInput
          label="迴路間距"
          value={draft.loopStride}
          width={5}
          onChange={(loopStride) => onPatch({ loopStride })}
        />
      </label>
      {modbus && (
        <>
          <label
            title={`一次最多讀幾個暫存器，Modbus 上限 ${maxRegisterBlock}`}
          >
            <span>暫存器區塊</span>
            <NumberInput
              label="暫存器區塊"
              value={draft.registerBlock}
              width={4}
              onChange={(registerBlock) => onPatch({ registerBlock })}
            />
          </label>
          <label
            title={`一次最多讀幾個線圈或接點，Modbus 上限 ${maxCoilBlock}`}
          >
            <span>線圈區塊</span>
            <NumberInput
              label="線圈區塊"
              value={draft.coilBlock}
              width={5}
              onChange={(coilBlock) => onPatch({ coilBlock })}
            />
          </label>
        </>
      )}
    </div>
  );
}
