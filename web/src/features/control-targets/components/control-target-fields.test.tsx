// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ActionFields,
  AlarmSelect,
  CompareFields,
  NoticeFields,
  PointSelect,
  SecondsInput,
  TimeFields,
  ValueInput,
  type ControlTargetCatalog,
} from '..';

afterEach(cleanup);

const points = [
  {
    id: 'sw',
    label: 'A 燈－開關',
    writable: true,
    arming: false,
    states: [
      { value: 1, text: '開' },
      { value: 0, text: '關' },
    ],
  },
  { id: 'temp', label: '冷氣－溫度', writable: false, unit: '°C' },
  { id: 'pir', label: '紅外線', writable: false, arming: true },
] as unknown as ControlTargetCatalog['points'];
const catalog: ControlTargetCatalog = {
  points,
  alarms: [
    { source: 'group', id: 'g', label: '群組：火警' },
    { source: 'point', id: 'p', label: '紅外線－入侵' },
  ],
  point: (id) => points.find((point) => point.id === id),
};

const select = (label: string) =>
  screen.getByLabelText<HTMLSelectElement>(label);
const options = (label: string) =>
  [...select(label).options].map((option) => option.textContent);
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('控制對象欄位', () => {
  it('點位選單列出全部點位', () => {
    const onChange = vi.fn();
    render(<PointSelect catalog={catalog} value="" onChange={onChange} />);
    expect(options('點位')).toEqual([
      '請選擇',
      'A 燈－開關',
      '冷氣－溫度',
      '紅外線',
    ]);
    change('點位', 'temp');
    expect(onChange).toHaveBeenCalledWith('temp');
  });

  it('數值點位填數字並顯示單位，清空回報 null', () => {
    const onChange = vi.fn();
    const { container } = render(
      <ValueInput
        catalog={catalog}
        pointId="temp"
        label="值"
        value={26}
        onChange={onChange}
      />,
    );
    expect(container.textContent).toBe('值°C');
    change('值', '');
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('警報開關與可不動作的選單', () => {
    const onChange = vi.fn();
    render(
      <ValueInput
        catalog={catalog}
        pointId="pir"
        arming
        allowNone
        label="值"
        value={null}
        onChange={onChange}
      />,
    );
    expect(options('值')).toEqual(['不動作', '警報開啟', '警報關閉']);
    change('值', '0');
    expect(onChange).toHaveBeenCalledWith(0);
  });

  it('有狀態的點位只能比較等於或不等於', () => {
    render(
      <CompareFields
        catalog={catalog}
        pointId="sw"
        op="eq"
        value={1}
        onChange={() => {}}
      />,
    );
    expect(select('比較').options).toHaveLength(2);
  });

  it('範圍比較顯示下限與上限；比較另一點位時不顯示固定值', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <CompareFields
        catalog={catalog}
        pointId="temp"
        op="between"
        value={1}
        value2={2}
        onChange={onChange}
      />,
    );
    change('上限', '9');
    expect(onChange).toHaveBeenCalledWith({
      op: 'between',
      value: 1,
      value2: 9,
    });
    rerender(
      <CompareFields
        catalog={catalog}
        pointId="temp"
        op="gt"
        value={null}
        againstPoint
        onChange={onChange}
      >
        <span>比較對象</span>
      </CompareFields>,
    );
    expect(screen.getByText('比較對象')).toBeTruthy();
    expect(screen.queryByLabelText('值')).toBeNull();
    expect(options('比較')).not.toContain('在範圍內');
  });

  it('警報選單依群組與點位分組', () => {
    const onChange = vi.fn();
    render(
      <AlarmSelect
        catalog={catalog}
        source="group"
        value=""
        onChange={onChange}
      />,
    );
    change('警報或群組', JSON.stringify(['point', 'p']));
    expect(onChange).toHaveBeenCalledWith({ source: 'point', id: 'p' });
  });

  it('跨午夜時段提示隔天結束，可勾選星期', () => {
    const onChange = vi.fn();
    render(
      <TimeFields days={[1]} from="18:00" to="08:00" onChange={onChange} />,
    );
    expect(screen.getByText('跨午夜：到隔天 08:00')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: '二' }));
    expect(onChange).toHaveBeenCalledWith({
      days: [1, 2],
      from: '18:00',
      to: '08:00',
    });
  });

  it('秒數不可為負', () => {
    const onChange = vi.fn();
    const { container } = render(
      <SecondsInput label="持續" value={10} onChange={onChange} />,
    );
    expect(container.textContent).toBe('持續秒');
    change('持續', '-3');
    expect(onChange).toHaveBeenCalledWith(0);
  });

  it('控制對象只列可控制點位與警報開關，換對象時清空動作值', () => {
    const onChange = vi.fn();
    render(
      <ActionFields
        catalog={catalog}
        action={{ pointId: 'sw', arming: false, onTrue: 1, onFalse: null }}
        onChange={onChange}
      />,
    );
    expect(options('控制對象')).toEqual([
      '請選擇',
      'A 燈－開關',
      '紅外線 警報開關',
    ]);
    change('解除時', '0');
    expect(onChange).toHaveBeenLastCalledWith({
      pointId: 'sw',
      arming: false,
      onTrue: 1,
      onFalse: 0,
    });
    change('控制對象', JSON.stringify(['pir', true]));
    expect(onChange).toHaveBeenLastCalledWith({
      pointId: 'pir',
      arming: true,
      onTrue: null,
      onFalse: null,
    });
  });

  it('警報／紀錄可改成只寫操作紀錄', () => {
    const onChange = vi.fn();
    render(
      <NoticeFields value={{ level: '一般', text: '' }} onChange={onChange} />,
    );
    change('方式', '');
    expect(onChange).toHaveBeenCalledWith({ level: null, text: '' });
    change('說明', '火警');
    expect(onChange).toHaveBeenLastCalledWith({ level: '一般', text: '火警' });
  });
});
