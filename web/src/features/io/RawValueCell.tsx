import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  byteOrders,
  conversionTable,
  readingText,
  type AddressReadings,
  type ByteOrder,
} from './address-readings';
import {
  addressRef,
  isRegister,
  type IoAddress,
  type RegisterFormat,
} from './io';
import { convertedText } from './number-decode';

/** 點位目前使用的型別與順序，在換算表中框起來。 */
export type UsedDecode = ByteOrder & {
  readonly format: RegisterFormat;
  readonly pointName: string;
};

/**
 * ② 位址表的原始值：暫存器以 16 進位顯示，滑鼠移過或鍵盤停留時
 * 列出自此位址起各資料型別 × 字組／位元組順序的換算值。
 */
export function RawValueCell({
  address,
  addresses,
  readings,
  used,
}: {
  address: IoAddress;
  addresses: readonly IoAddress[];
  readings: AddressReadings;
  used: readonly UsedDecode[];
}) {
  const reading = readings[address.id];
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const tipId = useId();
  if (!reading) return <span className="unassigned">—</span>;
  if ('fault' in reading)
    return (
      <span className="raw-fault">
        <span aria-hidden="true">✕ </span>
        {readingText(address, reading)}
      </span>
    );
  const text = readingText(address, reading);
  if (!isRegister(address.area))
    return <code className="raw-value">{text}</code>;
  return (
    <>
      <button
        data-open={anchor ? true : undefined}
        type="button"
        className="raw-value raw-value--register"
        aria-describedby={anchor ? tipId : undefined}
        aria-label={`${addressRef(address)} 原始值 ${text}，查看各型別換算`}
        onMouseEnter={(event) => setAnchor(event.currentTarget)}
        onMouseLeave={() => setAnchor(null)}
        onFocus={(event) => setAnchor(event.currentTarget)}
        onBlur={() => setAnchor(null)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setAnchor(null);
        }}
      >
        <code>{text}</code>
        <span className="raw-value__hint" aria-hidden="true">
          ⓘ
        </span>
      </button>
      {anchor &&
        createPortal(
          <ConversionTip
            id={tipId}
            anchor={anchor}
            address={address}
            addresses={addresses}
            readings={readings}
            used={used}
          />,
          document.body,
        )}
    </>
  );
}

const gap = 6;
const margin = 8;

function ConversionTip({
  id,
  anchor,
  address,
  addresses,
  readings,
  used,
}: {
  id: string;
  anchor: HTMLElement;
  address: IoAddress;
  addresses: readonly IoAddress[];
  readings: AddressReadings;
  used: readonly UsedDecode[];
}) {
  const tip = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 0, top: 0, ready: false });
  const table = conversionTable(address, addresses, readings);

  // 先放在格子下方，超出視窗右側或下方時往左移或改放上方，不撐出捲軸
  useLayoutEffect(() => {
    const box = anchor.getBoundingClientRect();
    const size = tip.current?.getBoundingClientRect();
    if (!size) return;
    const left = Math.max(
      margin,
      Math.min(box.left, window.innerWidth - size.width - margin),
    );
    const below = box.bottom + gap;
    const top =
      below + size.height + margin <= window.innerHeight
        ? below
        : Math.max(margin, box.top - gap - size.height);
    setPosition({ left, top, ready: true });
  }, [anchor]);

  const isUsed = (format: RegisterFormat, order: ByteOrder) =>
    used.find(
      (item) =>
        item.format === format &&
        item.swapBytes === order.swapBytes &&
        // 16 位元型別不看字組順序
        (format.endsWith('16') || item.lowWordFirst === order.lowWordFirst),
    );

  return (
    <div
      ref={tip}
      id={id}
      role="tooltip"
      className="conversion-tip"
      style={{
        left: position.left,
        top: position.top,
        visibility: position.ready ? 'visible' : 'hidden',
      }}
    >
      <p className="conversion-tip__head">
        {addressRef(address)} 起：
        {table.registers.map((item) => (
          <code key={item.ref} title={item.ref}>
            {item.text}
          </code>
        ))}
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">型別</th>
            {byteOrders.map((item) => (
              <th scope="col" key={item.label}>
                {item.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.format}>
              <th scope="row">
                <code>{row.format}</code>
              </th>
              {row.missing ? (
                <td colSpan={byteOrders.length} className="conversion-tip__na">
                  {row.missing}
                </td>
              ) : (
                row.cells.map((cell, index) => {
                  const order = byteOrders[index].order;
                  const mark =
                    'value' in cell ? isUsed(row.format, order) : undefined;
                  return (
                    <td
                      key={byteOrders[index].label}
                      data-used={mark ? true : undefined}
                      title={
                        mark ? `「${mark.pointName}」使用此設定` : undefined
                      }
                      className={
                        'value' in cell && cell.value !== undefined
                          ? undefined
                          : 'conversion-tip__na'
                      }
                    >
                      {'value' in cell ? convertedText(cell.value) : '—'}
                    </td>
                  );
                })
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="conversion-tip__foot">
        未套用小數位與倍率；16 位元型別不適用字組順序。
        {used.length > 0 && '框線為點位目前的設定。'}
      </p>
    </div>
  );
}
