import { Link, useNavigate } from 'react-router';
import './page-tabs.css';

/** 同一子系統的多個頁面；onLeave 需要詢問時回傳 Promise，不同意時留在目前頁面。 */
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
  onLeave?: () => true | Promise<boolean>;
}) {
  const navigate = useNavigate();
  return (
    <nav className="page-tabs" aria-label={label}>
      {pages.map(({ href, name }) => (
        <Link
          key={href}
          to={href}
          aria-current={href === current ? 'page' : undefined}
          onClick={async (event) => {
            const leaving = onLeave?.() ?? true;
            if (leaving === true) return;
            event.preventDefault();
            if (await leaving) await navigate(href);
          }}
        >
          {name}
        </Link>
      ))}
    </nav>
  );
}
