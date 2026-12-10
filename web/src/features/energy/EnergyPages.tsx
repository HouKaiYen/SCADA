import type { MeterKind } from '../io/io';
import { meterKindNames } from '../io/meter';

const pages = [
  { kind: 'electric', path: '' },
  { kind: 'water', path: '/water' },
] as const;

/** 能源管理的電表、水表兩個頁面；onLeave 回傳 false 時留在目前頁面。 */
export function EnergyPages({
  base,
  current,
  onLeave,
}: {
  base: string;
  current: MeterKind;
  onLeave?: () => boolean;
}) {
  return (
    <nav className="energy-pages" aria-label="能源管理頁面">
      {pages.map(({ kind, path }) => (
        <a
          key={kind}
          href={`${base}${path}`}
          aria-current={kind === current ? 'page' : undefined}
          onClick={(event) => {
            if (onLeave && !onLeave()) event.preventDefault();
          }}
        >
          {meterKindNames[kind]}
        </a>
      ))}
    </nav>
  );
}
