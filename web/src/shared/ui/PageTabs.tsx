import { Link } from 'react-router';
import './page-tabs.css';

/** 同一子系統的多個頁面；onLeave 回傳 false 時留在目前頁面。 */
export function PageTabs({
  label,
  pages,
  current,
  onLeave,
}: {
  label: string;
  pages: readonly { readonly href: string; readonly name: string }[];
  /** 目前頁面的 href */
  current: string;
  onLeave?: () => boolean;
}) {
  return (
    <nav className="page-tabs" aria-label={label}>
      {pages.map(({ href, name }) => (
        <Link
          key={href}
          to={href}
          aria-current={href === current ? 'page' : undefined}
          onClick={(event) => {
            if (onLeave && !onLeave()) event.preventDefault();
          }}
        >
          {name}
        </Link>
      ))}
    </nav>
  );
}
