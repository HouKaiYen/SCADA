import type { ReactNode } from 'react';
import type { MeterItem } from '@/features/equipment';

/** 尚未綁定點位的表計項目列。 */
export function UnboundMeterRow({
  item,
  shown,
  addressSelect,
  check,
}: {
  item: MeterItem;
  shown: boolean;
  addressSelect: ReactNode;
  check: ReactNode;
}) {
  return (
    <tr className="meter-row" data-off={!shown || undefined}>
      <th scope="row">
        {item.label}
        <small className="point-sub">{item.unit}</small>
      </th>
      <td colSpan={4}>{shown ? addressSelect : '不顯示'}</td>
      <td>{check}</td>
    </tr>
  );
}
